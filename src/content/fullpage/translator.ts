/**
 * Full-page text walker + translation injector.
 *
 * Uses TreeWalker to find text nodes, skips non-content elements,
 * chunks long text by sentence boundaries, and injects translated
 * spans below the original text. Translates with configurable concurrency.
 */

import { getCached, setCached, invalidateCache, cacheSize } from './cache';

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'TEXTAREA', 'PRE', 'CODE', 'SVG', 'MATH',
  'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'VIDEO', 'AUDIO',
]);

const CHUNK_SIZE = 500;
const MAX_CONCURRENT = 3;
const MIN_TEXT_LENGTH = 2;

type TranslateFn = (text: string) => Promise<string>;

interface TextNodeInfo {
  node: Text;
  text: string;
}

/** Track injected spans per text node for cleanup. */
const injectedMap = new WeakMap<Text, HTMLElement>();

/** Collect translatable text nodes from the document body. */
function collectTextNodes(): TextNodeInfo[] {
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node: Text) {
        const text = node.textContent?.trim() ?? '';
        if (text.length < MIN_TEXT_LENGTH) return NodeFilter.FILTER_REJECT;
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
    if (text.length >= MIN_TEXT_LENGTH) {
      nodes.push({ node, text });
    }
  }
  return nodes;
}

/** Split text into chunks at sentence boundaries. */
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

/**
 * Run async tasks with a concurrency limit.
 * Returns when all tasks complete.
 */
async function withConcurrency(
  tasks: Array<() => Promise<void>>,
  limit: number,
): Promise<void> {
  const results: Promise<void>[] = [];
  for (const task of tasks) {
    const p = task().then(() => {
      const idx = results.indexOf(p);
      if (idx >= 0) results.splice(idx, 1);
    });
    results.push(p);
    if (results.length >= limit) {
      await Promise.race(results);
    }
  }
  await Promise.all(results);
}

/** Translate all collectible text nodes on the page. */
export async function translatePage(
  translateFn: TranslateFn,
  providerId: string,
  targetLang: string,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const nodes = collectTextNodes();
  let done = 0;
  const total = nodes.length;
  if (total === 0) {
    onProgress(0, 0);
    return;
  }

  const tasks = nodes.map((info) => async () => {
    const cached = getCached(info.text, providerId, targetLang);
    if (cached !== undefined) {
      injectTranslation(info.node, cached);
    } else {
      const chunks = chunkText(info.text);
      let translated: string;
      if (chunks.length === 1) {
        translated = await translateFn(info.text);
      } else {
        const chunkResults: string[] = [];
        for (let i = 0; i < chunks.length; i++) {
          const cCached = getCached(chunks[i], providerId, targetLang);
          chunkResults.push(cCached !== undefined ? cCached : await translateFn(chunks[i]));
        }
        for (let i = 0; i < chunks.length; i++) {
          setCached(chunks[i], providerId, targetLang, chunkResults[i]);
        }
        translated = chunkResults.join('');
      }
      setCached(info.text, providerId, targetLang, translated);
      injectTranslation(info.node, translated);
    }
    done++;
    onProgress(done, total);
  });

  await withConcurrency(tasks, MAX_CONCURRENT);
}

/** Inject translated text BELOW the original text node's parent. */
function injectTranslation(node: Text, translation: string): void {
  // Check for existing injection.
  const existing = injectedMap.get(node);
  if (existing) {
    existing.textContent = translation;
    return;
  }

  const span = document.createElement('span');
  span.className = 'st-fullpage-trans';
  span.style.cssText =
    'display:block;color:#0d9488;font-style:italic;margin-top:1px;font-size:0.95em;';
  span.textContent = translation;

  const parent = node.parentNode;
  if (!parent) return;

  if (parent.nodeType === Node.ELEMENT_NODE) {
    const tag = (parent as Element).tagName;
    if (tag === 'P' || tag === 'LI' || tag === 'TD' || tag === 'TH' ||
        tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4' ||
        tag === 'H5' || tag === 'H6' || tag === 'DIV' || tag === 'BLOCKQUOTE') {
      (parent as Element).insertAdjacentElement('afterend', span);
    } else {
      // Inline context: wrap text in a span, insert translation after.
      const origWrap = document.createElement('span');
      origWrap.className = 'st-fullpage-orig';
      parent.replaceChild(origWrap, node);
      origWrap.appendChild(node);
      origWrap.insertAdjacentElement('afterend', span);
    }
  }
  injectedMap.set(node, span);
}

/** Remove all injected translation spans and restore original text nodes. */
export function removeTranslations(): void {
  document.querySelectorAll('.st-fullpage-trans').forEach((el) => el.remove());
  document.querySelectorAll('.st-fullpage-orig').forEach((el) => {
    const parent = el.parentNode;
    if (!parent) return;
    while (el.firstChild) {
      parent.insertBefore(el.firstChild, el);
    }
    parent.removeChild(el);
  });
}

export { invalidateCache, cacheSize };
