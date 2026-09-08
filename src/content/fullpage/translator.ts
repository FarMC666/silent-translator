/**
 * Full-page text walker + translation injector.
 *
 * Text nodes are translated in bounded parallel batches. Original whitespace
 * and node contents are preserved so switching views or cancelling a run is
 * lossless, including around inline HTML elements.
 */

import { getCached, setCached, invalidateCache, cacheSize } from './cache';
import type { SourceLang } from '@/shared/types';

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'TEXTAREA', 'PRE', 'CODE', 'SVG', 'MATH',
  'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'VIDEO', 'AUDIO',
]);

const CHUNK_SIZE = 500;
const MAX_CONCURRENT = 3;
const MIN_TEXT_LENGTH = 5;

type TranslateFn = (text: string) => Promise<string>;

interface TextNodeInfo {
  node: Text;
  original: string;
  text: string;
  leading: string;
  trailing: string;
}

export interface TranslationStats {
  total: number;
  succeeded: number;
  failed: number;
}

export interface TranslatePageOptions {
  sourceLang?: SourceLang;
  signal?: AbortSignal;
}

/** Map of translated nodes to their exact original contents. */
const originalMap = new Map<Text, string>();

function languageKey(code: string): string {
  return code.trim().toLowerCase().replace('_', '-');
}

/**
 * Skip only when the user explicitly selected the same source and target.
 * Character-set heuristics cannot distinguish English, French, Spanish, etc.
 */
export function shouldTranslateText(
  text: string,
  sourceLang: SourceLang,
  targetLang: string,
): boolean {
  if (text.length < MIN_TEXT_LENGTH || isOnlyNumbersOrPunctuation(text)) return false;
  if (sourceLang === 'auto') return true;

  const source = languageKey(sourceLang);
  const target = languageKey(targetLang);
  if (source === target) return false;

  const sourceBase = source.split('-')[0];
  const targetBase = target.split('-')[0];
  // Chinese regional/script variants can require conversion; do not collapse them.
  return sourceBase === 'zh' || sourceBase !== targetBase;
}

/** Check if text is only numbers, punctuation and whitespace. */
function isOnlyNumbersOrPunctuation(text: string): boolean {
  return /^[\d\s\p{P}\p{S}]+$/u.test(text);
}

export function splitOuterWhitespace(text: string): {
  leading: string;
  core: string;
  trailing: string;
} {
  const leading = text.match(/^\s*/u)?.[0] ?? '';
  const withoutLeading = text.slice(leading.length);
  const trailing = withoutLeading.match(/\s*$/u)?.[0] ?? '';
  return {
    leading,
    core: withoutLeading.slice(0, withoutLeading.length - trailing.length),
    trailing,
  };
}

/** Collect translatable text nodes from the document body. */
function collectTextNodes(sourceLang: SourceLang, targetLang: string): TextNodeInfo[] {
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node: Text) {
        const { core } = splitOuterWhitespace(node.textContent ?? '');
        if (!shouldTranslateText(core, sourceLang, targetLang)) return NodeFilter.FILTER_REJECT;
        let parent: Node | null = node.parentElement;
        while (parent) {
          if (parent.nodeType === Node.ELEMENT_NODE &&
              SKIP_TAGS.has((parent as Element).tagName)) {
            return NodeFilter.FILTER_REJECT;
          }
          parent = parent.parentNode;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    },
  );

  const nodes: TextNodeInfo[] = [];
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    const original = node.textContent ?? '';
    const { leading, core, trailing } = splitOuterWhitespace(original);
    if (shouldTranslateText(core, sourceLang, targetLang)) {
      nodes.push({ node, original, text: core, leading, trailing });
    }
  }
  return nodes;
}

/** Split without discarding boundary whitespace or punctuation. */
export function chunkText(text: string, maxSize: number = CHUNK_SIZE): string[] {
  if (text.length <= maxSize) return [text];

  const chunks: string[] = [];
  let start = 0;
  const sentenceBreaks = /[。！？.!?\n]+/g;

  while (start < text.length) {
    let end = Math.min(start + maxSize, text.length);
    if (end < text.length) {
      let lastBreak = start;
      let match: RegExpExecArray | null;
      sentenceBreaks.lastIndex = start;
      while ((match = sentenceBreaks.exec(text)) !== null) {
        if (match.index > end) break;
        lastBreak = match.index + match[0].length;
      }
      if (lastBreak > start + maxSize / 2) end = lastBreak;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

function abortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('Translation cancelled', 'AbortError');
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError(signal);
}

async function withConcurrency(
  tasks: Array<() => Promise<void>>,
  limit: number,
  signal?: AbortSignal,
): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      throwIfAborted(signal);
      const index = next++;
      await tasks[index]();
    }
  };
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, () => worker());
  await Promise.all(workers);
}

export async function translatePage(
  translateFn: TranslateFn,
  providerId: string,
  targetLang: string,
  onProgress: (done: number, total: number, failed: number) => void,
  options: TranslatePageOptions = {},
): Promise<TranslationStats> {
  const sourceLang = options.sourceLang ?? 'auto';
  const nodes = collectTextNodes(sourceLang, targetLang);
  let done = 0;
  let succeeded = 0;
  let failed = 0;
  const total = nodes.length;
  if (total === 0) {
    onProgress(0, 0, 0);
    return { total: 0, succeeded: 0, failed: 0 };
  }

  const translateSegment = async (segment: string): Promise<string> => {
    const { leading, core, trailing } = splitOuterWhitespace(segment);
    if (!core) return segment;
    const cached = getCached(core, providerId, targetLang);
    if (cached !== undefined) return `${leading}${cached}${trailing}`;
    const translated = await translateFn(core);
    throwIfAborted(options.signal);
    setCached(core, providerId, targetLang, translated);
    return `${leading}${translated}${trailing}`;
  };

  const tasks = nodes.map((info) => async () => {
    try {
      throwIfAborted(options.signal);
      const cached = getCached(info.text, providerId, targetLang);
      let translated: string;
      if (cached !== undefined) {
        translated = cached;
      } else {
        const chunks = chunkText(info.text);
        if (chunks.length === 1) {
          translated = await translateFn(info.text);
        } else {
          const translatedChunks: string[] = [];
          for (const chunk of chunks) translatedChunks.push(await translateSegment(chunk));
          translated = translatedChunks.join('');
        }
        throwIfAborted(options.signal);
        setCached(info.text, providerId, targetLang, translated);
      }
      throwIfAborted(options.signal);
      replaceWithTranslation(info, translated);
      succeeded++;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      failed++;
    } finally {
      done++;
      onProgress(done, total, failed);
    }
  });

  await withConcurrency(tasks, MAX_CONCURRENT, options.signal);
  return { total, succeeded, failed };
}

/** Replace text node content with translation; save exact original text. */
function replaceWithTranslation(info: TextNodeInfo, translation: string): void {
  if (!originalMap.has(info.node)) originalMap.set(info.node, info.original);
  info.node.textContent = `${info.leading}${translation}${info.trailing}`;
}

/** Restore all replaced text nodes to their original text. */
export function restoreOriginals(): void {
  for (const [node, original] of originalMap) {
    if (node.isConnected) node.textContent = original;
  }
}

/** Re-apply translations from cache while preserving original whitespace. */
export function reapplyTranslations(providerId: string, targetLang: string): void {
  for (const [node, original] of originalMap) {
    if (!node.isConnected) continue;
    const { leading, core, trailing } = splitOuterWhitespace(original);
    const cached = getCached(core, providerId, targetLang);
    if (cached !== undefined) node.textContent = `${leading}${cached}${trailing}`;
  }
}

/** Remove all tracked nodes and restore originals. */
export function removeTranslations(): void {
  restoreOriginals();
  originalMap.clear();
}

export { invalidateCache, cacheSize };
