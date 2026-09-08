import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chunkText,
  invalidateCache,
  removeTranslations,
  shouldTranslateText,
  splitOuterWhitespace,
  translatePage,
} from './translator';

interface FakeTextNode {
  textContent: string;
  isConnected: boolean;
  parentElement: null;
}

function installDocument(...values: string[]): FakeTextNode[] {
  const nodes = values.map((textContent) => ({
    textContent,
    isConnected: true,
    parentElement: null,
  }));
  const nodeFilter = { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
  vi.stubGlobal('NodeFilter', nodeFilter);
  vi.stubGlobal('Node', { ELEMENT_NODE: 1 });
  vi.stubGlobal('document', {
    body: {},
    createTreeWalker(
      _root: unknown,
      _whatToShow: number,
      filter: { acceptNode(node: Text): number },
    ) {
      const accepted = nodes.filter(
        (node) => filter.acceptNode(node as unknown as Text) === nodeFilter.FILTER_ACCEPT,
      );
      let index = 0;
      return { nextNode: () => accepted[index++] ?? null };
    },
  });
  return nodes;
}

afterEach(() => {
  removeTranslations();
  invalidateCache();
  vi.unstubAllGlobals();
});

describe('full-page text selection', () => {
  it('does not mistake one Latin-script language for another', () => {
    expect(shouldTranslateText('Hola mundo', 'es', 'en')).toBe(true);
    expect(shouldTranslateText('Bonjour le monde', 'auto', 'en')).toBe(true);
    expect(shouldTranslateText('Hello world', 'en', 'en-US')).toBe(false);
    expect(shouldTranslateText('繁體中文內容', 'zh-CN', 'zh-TW')).toBe(true);
  });

  it('preserves outer whitespace and exact chunk boundaries', () => {
    expect(splitOuterWhitespace('  hello world\n')).toEqual({
      leading: '  ',
      core: 'hello world',
      trailing: '\n',
    });
    const input = 'First sentence. Second sentence with spaces. Third sentence.';
    expect(chunkText(input, 24).join('')).toBe(input);
  });
});

describe('translatePage', () => {
  it('translates Latin text and preserves whitespace around inline nodes', async () => {
    const [node] = installDocument('  Hola mundo  ');
    const stats = await translatePage(
      async (text) => text.toUpperCase(),
      'test',
      'en',
      () => {},
      { sourceLang: 'es' },
    );
    expect(node.textContent).toBe('  HOLA MUNDO  ');
    expect(stats).toEqual({ total: 1, succeeded: 1, failed: 0 });
  });

  it('reports failed nodes instead of claiming complete success', async () => {
    const [good, bad] = installDocument('translate good', 'translate bad');
    const stats = await translatePage(
      async (text) => {
        if (text.endsWith('bad')) throw new Error('provider failed');
        return 'translated';
      },
      'test',
      'zh-CN',
      () => {},
    );
    expect(good.textContent).toBe('translated');
    expect(bad.textContent).toBe('translate bad');
    expect(stats).toEqual({ total: 2, succeeded: 1, failed: 1 });
  });

  it('does not write late results after cancellation', async () => {
    const [node] = installDocument('translate this');
    const controller = new AbortController();
    const run = translatePage(
      () => new Promise<string>((resolve) => {
        setTimeout(() => resolve('late result'), 0);
      }),
      'test',
      'zh-CN',
      () => {},
      { signal: controller.signal },
    );
    controller.abort();
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(node.textContent).toBe('translate this');
  });
});
