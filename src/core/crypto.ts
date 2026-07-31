/**
 * API Key encryption (v0.3.0)
 *
 * Uses Web Crypto (SubtleCrypto) to encrypt API keys stored in
 * chrome.storage.local. Key derivation:
 *
 *   PBKDF2(extensionId + salt, 100k iterations) → AES-GCM 256-bit
 *
 * The salt is stored alongside the key in storage so the derived key
 * is reproducible across sessions and extension updates (extension ID
 * is stable as long as the key pair doesn't change).
 *
 * Migration: plaintext apiKey is auto-encrypted on first load; the
 * storage layer is transparent — callers don't need to know about
 * encryption.
 */

const ALGO = 'AES-GCM';
const KEY_LEN = 256;
const PBKDF2_ALGO = 'PBKDF2';
const ITERATIONS = 100_000;
const SALT_KEY = 'silent-translator-crypto-salt';

/** Minimal storage interface for reading/writing the crypto salt. */
export interface CryptoStorage {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

let _keyPromise: Promise<CryptoKey> | undefined;

/** Check if the crypto subsystem is available (not in test / non-extension context). */
function isCryptoAvailable(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local && !!chrome.runtime?.id && typeof crypto !== 'undefined' && !!crypto.subtle;
}

function getStorage(): CryptoStorage {
  return chrome.storage.local as unknown as CryptoStorage;
}

async function getOrCreateSalt(area: CryptoStorage = getStorage()): Promise<Uint8Array> {
  const bag = await area.get(SALT_KEY);
  if (bag[SALT_KEY]) {
    const encoded = bag[SALT_KEY] as string;
    return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  }
  // Generate a fresh 16-byte salt.
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await area.set({ [SALT_KEY]: btoa(String.fromCharCode(...salt)) });
  return salt;
}

async function deriveKey(salt: Uint8Array, extId: string): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(extId),
    PBKDF2_ALGO,
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: PBKDF2_ALGO,
      salt: salt as BufferSource,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: ALGO, length: KEY_LEN },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function getKey(area?: CryptoStorage): Promise<CryptoKey> {
  if (!_keyPromise) {
    _keyPromise = (async () => {
      const salt = await getOrCreateSalt(area);
      const extId = chrome.runtime.id;
      return deriveKey(salt, extId);
    })();
  }
  return _keyPromise;
}

/** Clear the cached key promise (e.g. after salt rotation — not used currently). */
export function resetCryptoKey(): void {
  _keyPromise = undefined;
}

/**
 * Encrypt a plaintext string → base64-encoded ciphertext (IV prepended).
 * Returns null if the plaintext is empty or crypto is unavailable.
 */
export async function encryptApiKey(plaintext: string, area?: CryptoStorage): Promise<string | null> {
  if (!plaintext || !isCryptoAvailable()) return null;
  const key = await getKey(area);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: ALGO, iv }, key, encoded);
  // Prepend IV to ciphertext.
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return btoa(String.fromCharCode(...combined));
}

/**
 * Decrypt a base64-encoded ciphertext (with prepended IV) → plaintext string.
 * Returns null if the ciphertext is empty/absent or crypto is unavailable.
 */
export async function decryptApiKey(ciphertext: string, area?: CryptoStorage): Promise<string | null> {
  if (!ciphertext || !isCryptoAvailable()) return null;
  try {
    const key = await getKey(area);
    const combined = Uint8Array.from(atob(ciphertext), (c) => c.charCodeAt(0));
    const iv = combined.slice(0, 12);
    const data = combined.slice(12);
    const decrypted = await crypto.subtle.decrypt({ name: ALGO, iv }, key, data);
    return new TextDecoder().decode(decrypted);
  } catch {
    // If decryption fails (corrupted data), return null.
    return null;
  }
}
