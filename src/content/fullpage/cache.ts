/**
 * In-memory translation cache for full-page translation.
 *
 * Cache key = `${pageUrl}|${textHash}|${providerId}|${targetLang}`
 * Lives for the lifetime of the page; cleared on navigation.
 */

interface CacheEntry {
  translation: string;
  timestamp: number;
}

const store = new Map<string, CacheEntry>();

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) - h + text.charCodeAt(i)) | 0;
  }
  return h;
}

function makeKey(
  text: string,
  providerId: string,
  targetLang: string,
): string {
  return `${hash(text)}|${providerId}|${targetLang}`;
}

export function getCached(
  text: string,
  providerId: string,
  targetLang: string,
): string | undefined {
  return store.get(makeKey(text, providerId, targetLang))?.translation;
}

export function setCached(
  text: string,
  providerId: string,
  targetLang: string,
  translation: string,
): void {
  store.set(makeKey(text, providerId, targetLang), { translation, timestamp: Date.now() });
}

export function invalidateCache(): void {
  store.clear();
}

export function cacheSize(): number {
  return store.size;
}
