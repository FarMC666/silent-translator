/**
 * chrome.storage.local wrapper (docs/PLAN.md §7).
 *
 * All app state lives under a single root key so reads/writes are atomic and
 * easy to migrate. Nothing here ever leaves the device (§11): no sync storage,
 * no network. The storage area is injectable so unit tests can run without a
 * browser (see storage.test.ts).
 */

import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_STATE,
  type AppSettings,
  type StorageState,
  type StoredProviderConfig,
} from '@/shared/types';

const ROOT_KEY = 'silent-translator';

/** Minimal subset of chrome.storage.StorageArea we depend on. */
export interface StorageArea {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

function defaultArea(): StorageArea {
  // Guarded so importing this module in a non-extension test context won't throw.
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    throw new Error('chrome.storage.local is unavailable in this context');
  }
  return chrome.storage.local as unknown as StorageArea;
}

/** Deep-merge persisted state onto defaults so new keys get sane values. */
function hydrate(raw: Partial<StorageState> | undefined): StorageState {
  if (!raw) return structuredClone(DEFAULT_STATE);
  return {
    schemaVersion: raw.schemaVersion ?? CURRENT_SCHEMA_VERSION,
    settings: { ...DEFAULT_STATE.settings, ...raw.settings },
    providers: raw.providers ?? [],
    customProviders: raw.customProviders ?? [],
    grantedHosts: raw.grantedHosts ?? [],
  };
}

/** Placeholder for future schema migrations (§7 schemaVersion). */
function migrate(state: StorageState): StorageState {
  // v1 is the initial schema; no migrations yet.
  return { ...state, schemaVersion: CURRENT_SCHEMA_VERSION };
}

export async function loadState(area: StorageArea = defaultArea()): Promise<StorageState> {
  const bag = await area.get(ROOT_KEY);
  return migrate(hydrate(bag[ROOT_KEY] as Partial<StorageState> | undefined));
}

export async function saveState(
  state: StorageState,
  area: StorageArea = defaultArea(),
): Promise<void> {
  await area.set({ [ROOT_KEY]: state });
}

/** Read-modify-write helper. */
export async function updateState(
  mutator: (draft: StorageState) => StorageState | void,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  const current = await loadState(area);
  const draft = structuredClone(current);
  const next = mutator(draft) ?? draft;
  await saveState(next, area);
  return next;
}

export async function patchSettings(
  patch: Partial<AppSettings>,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  return updateState((draft) => {
    draft.settings = { ...draft.settings, ...patch };
  }, area);
}

export async function upsertProvider(
  config: StoredProviderConfig,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  return updateState((draft) => {
    const idx = draft.providers.findIndex((p) => p.id === config.id);
    if (idx >= 0) draft.providers[idx] = config;
    else draft.providers.push(config);
  }, area);
}

export async function removeProvider(
  id: string,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  return updateState((draft) => {
    draft.providers = draft.providers.filter((p) => p.id !== id);
    if (draft.settings.defaultProviderId === id) draft.settings.defaultProviderId = null;
  }, area);
}

export async function addCustomProvider(
  spec: import('@/shared/types').CustomProviderSpec,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  return updateState((draft) => {
    const idx = draft.customProviders.findIndex((c) => c.id === spec.id);
    if (idx >= 0) draft.customProviders[idx] = spec;
    else draft.customProviders.push(spec);
  }, area);
}

export async function removeCustomProvider(
  id: string,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  return updateState((draft) => {
    draft.customProviders = draft.customProviders.filter((c) => c.id !== id);
    draft.providers = draft.providers.filter((p) => p.id !== id);
    if (draft.settings.defaultProviderId === id) draft.settings.defaultProviderId = null;
  }, area);
}

export { ROOT_KEY };
