/**
 * In-memory translation cache for full-page translation.
 *
 * Cache key includes the full source text, provider and target language.
 * Lives for the lifetime of the page; cleared on navigation.
 */

interface CacheEntry {
  translation: string;
}

const store = new Map<string, CacheEntry>();

function makeKey(
  text: string,
  providerId: string,
  targetLang: string,
): string {
  return JSON.stringify([providerId, targetLang, text]);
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
  store.set(makeKey(text, providerId, targetLang), { translation });
}

export function invalidateCache(): void {
  store.clear();
}

export function cacheSize(): number {
  return store.size;
}
