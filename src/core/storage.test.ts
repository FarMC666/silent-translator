import { describe, it, expect } from 'vitest';
import {
  loadState,
  saveState,
  patchSettings,
  upsertProvider,
  removeProvider,
  addCustomProvider,
  removeCustomProvider,
  ROOT_KEY,
  type StorageArea,
} from './storage';
import { CURRENT_SCHEMA_VERSION } from '@/shared/types';

/** In-memory fake of chrome.storage.local — no browser needed. */
function makeFakeArea(seed: Record<string, unknown> = {}): StorageArea {
  const store = new Map<string, unknown>(Object.entries(seed));
  return {
    async get(keys) {
      const out: Record<string, unknown> = {};
      const list = keys == null ? [...store.keys()] : Array.isArray(keys) ? keys : [keys];
      for (const k of list) if (store.has(k)) out[k] = store.get(k);
      return out;
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) store.set(k, v);
    },
  };
}

describe('storage', () => {
  it('returns defaults when empty', async () => {
    const area = makeFakeArea();
    const state = await loadState(area);
    expect(state.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(state.settings.targetLang).toBeNull();
    expect(state.settings.targetLangUserSet).toBe(false);
    expect(state.providers).toEqual([]);
    expect(state.grantedHosts).toEqual([]);
  });

  it('round-trips saved state', async () => {
    const area = makeFakeArea();
    const state = await loadState(area);
    state.settings.theme = 'dark';
    await saveState(state, area);
    const reloaded = await loadState(area);
    expect(reloaded.settings.theme).toBe('dark');
  });

  it('merges new default keys onto partial persisted state', async () => {
    const area = makeFakeArea({ [ROOT_KEY]: { settings: { theme: 'light' } } });
    const state = await loadState(area);
    expect(state.settings.theme).toBe('light');
    expect(state.settings.defaultProviderId).toBe(null); // default filled in
  });

  it('patchSettings updates only given keys', async () => {
    const area = makeFakeArea();
    await patchSettings({ targetLang: 'zh-CN', targetLangUserSet: true }, area);
    const state = await loadState(area);
    expect(state.settings.targetLang).toBe('zh-CN');
    expect(state.settings.targetLangUserSet).toBe(true);
    expect(state.settings.sourceLang).toBe('auto'); // untouched
  });

  it('serializes concurrent read-modify-write updates', async () => {
    const area = makeFakeArea();
    await Promise.all([
      patchSettings({ theme: 'dark' }, area),
      patchSettings({ sourceLang: 'ja' }, area),
    ]);
    const state = await loadState(area);
    expect(state.settings.theme).toBe('dark');
    expect(state.settings.sourceLang).toBe('ja');
  });

  it('upsertProvider inserts then updates by id', async () => {
    const area = makeFakeArea();
    await upsertProvider({ id: 'claude', apiKey: 'a' }, area);
    await upsertProvider({ id: 'claude', apiKey: 'b' }, area);
    const state = await loadState(area);
    expect(state.providers).toHaveLength(1);
    expect(state.providers[0].apiKey).toBe('b');
  });

  it('removeProvider clears defaultProviderId when it matches', async () => {
    const area = makeFakeArea();
    await upsertProvider({ id: 'deepl' }, area);
    await patchSettings({ defaultProviderId: 'deepl' }, area);
    await removeProvider('deepl', area);
    const state = await loadState(area);
    expect(state.providers).toHaveLength(0);
    expect(state.settings.defaultProviderId).toBeNull();
  });

  it('addCustomProvider inserts then updates by id', async () => {
    const area = makeFakeArea();
    const spec = {
      id: 'custom-x',
      displayName: 'X',
      endpoint: 'https://h/v1/chat/completions',
      defaultModel: 'm',
    };
    await addCustomProvider(spec, area);
    await addCustomProvider({ ...spec, displayName: 'X2' }, area);
    const state = await loadState(area);
    expect(state.customProviders).toHaveLength(1);
    expect(state.customProviders[0].displayName).toBe('X2');
  });

  it('removeCustomProvider also drops its config and default', async () => {
    const area = makeFakeArea();
    await addCustomProvider(
      { id: 'custom-y', displayName: 'Y', endpoint: 'https://h/x', defaultModel: 'm' },
      area,
    );
    await upsertProvider({ id: 'custom-y', apiKey: 'k' }, area);
    await patchSettings({ defaultProviderId: 'custom-y' }, area);
    await removeCustomProvider('custom-y', area);
    const state = await loadState(area);
    expect(state.customProviders).toHaveLength(0);
    expect(state.providers.find((p) => p.id === 'custom-y')).toBeUndefined();
    expect(state.settings.defaultProviderId).toBeNull();
  });
});
