/**
 * chrome.storage.local wrapper (docs/PLAN.md §7).
 *
 * All app state lives under a single root key so snapshots are easy to migrate;
 * read-modify-write updates are serialized to prevent lost updates. Nothing
 * here ever leaves the device (§11): no sync storage,
 * no network. The storage area is injectable so unit tests can run without a
 * browser (see storage.test.ts).
 *
 * v0.3.0: API keys are transparently encrypted at rest using AES-GCM (see
 * crypto.ts). The in-memory StorageState always holds decrypted values;
 * encryption/decryption happens at the storage boundary. Unencrypted keys
 * from v0.2.0 are auto-migrated on first load when Web Crypto is available.
 */

import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_STATE,
  type AppSettings,
  type StorageState,
  type StoredProviderConfig,
} from '@/shared/types';
import { encryptApiKey, decryptApiKey } from './crypto';

const ROOT_KEY = 'silent-translator';
const WRITE_LOCK = `${ROOT_KEY}-storage-write`;

interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

let localWriteQueue: Promise<void> = Promise.resolve();

/** Serialize root-object updates across extension contexts when Web Locks is available. */
async function withWriteLock<T>(operation: () => Promise<T>): Promise<T> {
  const lockManager =
    typeof navigator === 'undefined'
      ? undefined
      : (navigator as Navigator & { locks?: LockManagerLike }).locks;
  if (lockManager) return lockManager.request(WRITE_LOCK, operation);

  // Node tests and older runtimes still get in-context serialization.
  const previous = localWriteQueue;
  let release = (): void => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  localWriteQueue = previous.then(() => current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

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

/**
 * Decrypt all provider API keys in-place. Non-encrypted keys (legacy plaintext)
 * are left as-is for detection by encryptProvidersOnSave.
 */
async function decryptProviders(
  providers: StoredProviderConfig[],
): Promise<{ providers: StoredProviderConfig[]; hasPlaintext: boolean }> {
  let hasPlaintext = false;
  const result = await Promise.all(
    providers.map(async (p) => {
      if (!p.apiKey) return p;
      // Try to decrypt — if it's plaintext (legacy), decryptApiKey returns null
      // and we keep the plaintext value for migration.
      const decrypted = await decryptApiKey(p.apiKey);
      if (decrypted !== null) {
        return { ...p, apiKey: decrypted };
      }
      hasPlaintext = true;
      return p;
    }),
  );
  return { providers: result, hasPlaintext };
}

export async function loadState(area: StorageArea = defaultArea()): Promise<StorageState> {
  const bag = await area.get(ROOT_KEY);
  const hydrated = migrate(hydrate(bag[ROOT_KEY] as Partial<StorageState> | undefined));

  // Decrypt encrypted API keys. Legacy plaintext keys are left in place
  // and will be encrypted when the user next saves a provider config.
  const decrypted = await decryptProviders(hydrated.providers);
  hydrated.providers = decrypted.providers;

  // Rewrite legacy plaintext immediately when crypto is available. In test or
  // non-extension contexts saveState safely leaves values unchanged.
  if (decrypted.hasPlaintext) await saveState(hydrated, area);

  return hydrated;
}

export async function saveState(
  state: StorageState,
  area: StorageArea = defaultArea(),
): Promise<void> {
  // Encrypt all API keys before persisting.
  const encrypted = await Promise.all(
    state.providers.map(async (p) => {
      if (!p.apiKey) return p;
      const encryptedKey = await encryptApiKey(p.apiKey);
      if (encryptedKey === null) return p;
      return { ...p, apiKey: encryptedKey };
    }),
  );
  await area.set({ [ROOT_KEY]: { ...state, providers: encrypted } });
}

/** Read-modify-write helper. */
export async function updateState(
  mutator: (draft: StorageState) => StorageState | void,
  area: StorageArea = defaultArea(),
): Promise<StorageState> {
  return withWriteLock(async () => {
    const current = await loadState(area);
    const draft = structuredClone(current);
    const next = mutator(draft) ?? draft;
    await saveState(next, area);
    return next;
  });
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
