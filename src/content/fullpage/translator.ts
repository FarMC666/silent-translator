/**
 * Full-page text walker + translation injector.
 *
 * Uses TreeWalker to find text nodes, skips non-content elements,
 * chunks long text by sentence boundaries, and REPLACES original
 * text with translation (preserving layout). Original text is saved
 * for "show original" toggle.
 *
 * v0.3.0: replaced "inject below" scheme with text replacement.
 */

import { getCached, setCached, invalidateCache, cacheSize } from './cache';

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'TEXTAREA', 'PRE', 'CODE', 'SVG', 'MATH',
  'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'VIDEO', 'AUDIO',
]);

const CHUNK_SIZE = 500;
const MAX_CONCURRENT = 3;
const MIN_TEXT_LENGTH = 5;

type TranslateFn = (text: string, context?: string) => Promise<string>;

interface TextNodeInfo {
  node: Text;
  text: string;
}

/** Map of original text → for "show original" toggle. */
const originalMap = new Map<Text, string>();

// ---- Language-script heuristic ----

function countCJK(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf)) n++;
  }
  return n;
}

function countKana(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x3040 && c <= 0x309f) || (c >= 0x30a0 && c <= 0x30ff)) n++;
  }
  return n;
}

function countHangul(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 0xac00 && c <= 0xd7af) n++;
  }
  return n;
}

/**
 * Is the text already primarily in the target language?
 * Returns true to SKIP translation.
 */
function isAlreadyInTargetLang(text: string, targetLang: string): boolean {
  const len = text.length;
  if (len === 0) return true;

  const target = targetLang.toLowerCase();

  // CJK target — skip text that's already mostly CJK
  if (target === 'zh-cn' || target === 'zh-tw') {
    const cjk = countCJK(text);
    if (cjk > len * 0.5) return true; // mostly Chinese → already in target
    return false;
  }

  // Japanese target — skip text that's already mostly Japanese
  if (target === 'ja') {
    const cjk = countCJK(text);
    const kana = countKana(text);
    if (cjk + kana > len * 0.3) return true;
    return false;
  }

  // Korean target — skip text that's already Hangul
  if (target === 'ko') {
    const hangul = countHangul(text);
    if (hangul > len * 0.5) return true;
    return false;
  }

  // Latin/other target — skip text that's mostly non-Latin (needs translation to Latin)
  // Only translate text that has significant CJK/Kana/Hangul content
  const cjk = countCJK(text);
  const kana = countKana(text);
  const hangul = countHangul(text);
  const nonLatin = cjk + kana + hangul;
  // If most characters are Latin/ASCII already, skip (already in target)
  if (nonLatin < len * 0.2) return true;
  return false;
}

/** Check if text is only numbers, punctuation and whitespace. */
function isOnlyNumbersOrPunctuation(text: string): boolean {
  return /^[\d\s\p{P}\p{S}]+$/u.test(text);
}

/** Collect translatable text nodes from the document body. */
function collectTextNodes(targetLang: string): TextNodeInfo[] {
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node: Text) {
        const text = node.textContent?.trim() ?? '';
        if (text.length < MIN_TEXT_LENGTH) return NodeFilter.FILTER_REJECT;
        if (isOnlyNumbersOrPunctuation(text)) return NodeFilter.FILTER_REJECT;
        if (isAlreadyInTargetLang(text, targetLang)) return NodeFilter.FILTER_REJECT;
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
    const text = node.textContent?.trim() ?? '';
    if (text.length >= MIN_TEXT_LENGTH && !isOnlyNumbersOrPunctuation(text)) {
      nodes.push({ node, text });
    }
  }
  return nodes;
}

function chunkText(text: string, maxSize: number = CHUNK_SIZE): string[] {
  if (text.length <= maxSize) return [text];

  const chunks: string[] = [];
  let start = 0;
  const sentenceBreaks = /[。！？.!?\n]+/g;

  while (start < text.length) {
    let end = Math.min(start + maxSize, text.length);
    if (end >= text.length) {
      chunks.push(text.slice(start).trim());
      break;
    }

    let lastBreak = start;
    let match: RegExpExecArray | null;
    sentenceBreaks.lastIndex = start;
    while ((match = sentenceBreaks.exec(text)) !== null) {
      if (match.index > end) break;
      lastBreak = match.index + match[0].length;
    }
    if (lastBreak > start + maxSize / 2) {
      end = lastBreak;
    }

    chunks.push(text.slice(start, end).trim());
    start = end;
  }
  return chunks.filter((c) => c.length >= MIN_TEXT_LENGTH);
}

async function withConcurrency(
  tasks: Array<() => Promise<void>>,
  limit: number,
): Promise<void> {
  const running: Array<Promise<void>> = [];
  for (const task of tasks) {
    const p = task()
      .catch(() => { /* errors handled per-task in translatePage */ })
      .then(() => {
        const idx = running.indexOf(p);
        if (idx >= 0) running.splice(idx, 1);
      });
    running.push(p);
    if (running.length >= limit) {
      await Promise.race(running);
    }
  }
  await Promise.all(running);
}

export async function translatePage(
  translateFn: TranslateFn,
  providerId: string,
  targetLang: string,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const nodes = collectTextNodes(targetLang);
  let done = 0;
  const total = nodes.length;
  if (total === 0) {
    onProgress(0, 0);
    return;
  }

  const tasks = nodes.map((info) => async () => {
    try {
      const cached = getCached(info.text, providerId, targetLang);
      if (cached !== undefined) {
        replaceWithTranslation(info.node, cached);
      } else {
        const chunks = chunkText(info.text);
        let translated: string;
        if (chunks.length === 1) {
          translated = await translateFn(info.text, /*context*/ info.text);
        } else {
          const chunkResults: string[] = [];
          for (let i = 0; i < chunks.length; i++) {
            const cCached = getCached(chunks[i], providerId, targetLang);
            chunkResults.push(cCached !== undefined ? cCached : await translateFn(chunks[i], chunks[i]));
          }
          for (let i = 0; i < chunks.length; i++) {
            setCached(chunks[i], providerId, targetLang, chunkResults[i]);
          }
          translated = chunkResults.join('');
        }
        setCached(info.text, providerId, targetLang, translated);
        replaceWithTranslation(info.node, translated);
      }
    } catch {
      // Individual node translation failed — skip and continue.
    }
    done++;
    onProgress(done, total);
  });

  await withConcurrency(tasks, MAX_CONCURRENT);
}

/** Replace text node content with translation; save original for toggle. */
function replaceWithTranslation(node: Text, translation: string): void {
  // Save original if not already saved.
  if (!originalMap.has(node)) {
    originalMap.set(node, node.textContent ?? '');
  }
  node.textContent = translation;
}

/** Restore all replaced text nodes to their original text. */
export function restoreOriginals(): void {
  for (const [node, original] of originalMap) {
    if (node.isConnected) {
      node.textContent = original;
    }
  }
}

/** Re-apply translations from cache. */
export function reapplyTranslations(providerId: string, targetLang: string): void {
  for (const [node] of originalMap) {
    if (!node.isConnected) continue;
    const original = originalMap.get(node);
    if (!original) continue;
    const cached = getCached(original, providerId, targetLang);
    if (cached !== undefined) {
      node.textContent = cached;
    }
  }
}

/** Remove all tracked nodes and restore originals. */
export function removeTranslations(): void {
  restoreOriginals();
  originalMap.clear();
}

export { invalidateCache, cacheSize };
