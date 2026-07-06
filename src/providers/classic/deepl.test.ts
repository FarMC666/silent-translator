import { describe, it, expect, vi } from 'vitest';
import { createDeepLProvider, toDeepLTarget, toDeepLSource } from './deepl';

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response;
}

describe('DeepL language mapping', () => {
  it('maps target codes', () => {
    expect(toDeepLTarget('zh-CN')).toBe('ZH');
    expect(toDeepLTarget('en')).toBe('EN-US');
    expect(toDeepLTarget('en-GB')).toBe('EN-GB');
    expect(toDeepLTarget('de')).toBe('DE');
  });

  it('omits source for auto', () => {
    expect(toDeepLSource('auto')).toBeUndefined();
    expect(toDeepLSource('en')).toBe('EN');
  });
});

describe('DeepL adapter', () => {
  it('sends correct request and parses response', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ translations: [{ detected_source_language: 'EN', text: '你好' }] }),
    );
    const provider = createDeepLProvider({ fetchImpl });

    const result = await provider.translate(
      { text: 'hello', from: 'auto', to: 'zh-CN' },
      { id: 'deepl', apiKey: 'test-key' },
    );

    expect(result.text).toBe('你好');
    expect(result.detectedSourceLang).toBe('en');
    expect(result.providerId).toBe('deepl');

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('api-free.deepl.com');
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: 'DeepL-Auth-Key test-key',
    });
    const body = (init as RequestInit).body as string;
    expect(body).toContain('target_lang=ZH');
    expect(body).toContain('text=hello');
    expect(body).not.toContain('source_lang'); // auto => omitted
  });

  it('throws on missing api key', async () => {
    const provider = createDeepLProvider({ fetchImpl: vi.fn() });
    await expect(
      provider.translate({ text: 'x', from: 'auto', to: 'en' }, { id: 'deepl' }),
    ).rejects.toThrow(/API Key/);
  });

  it('throws on HTTP error', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ message: 'quota' }, false, 456));
    const provider = createDeepLProvider({ fetchImpl });
    await expect(
      provider.translate({ text: 'x', from: 'auto', to: 'en' }, { id: 'deepl', apiKey: 'k' }),
    ).rejects.toThrow(/456/);
  });
});
