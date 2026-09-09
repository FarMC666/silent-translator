import { describe, it, expect, vi } from 'vitest';
import { createGoogleProvider, toGoogleTarget } from './google';

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response;
}

describe('Google language mapping', () => {
  it('maps target codes', () => {
    expect(toGoogleTarget('zh-CN')).toBe('zh-CN');
    expect(toGoogleTarget('zh')).toBe('zh-CN');
    expect(toGoogleTarget('zh-TW')).toBe('zh-TW');
    expect(toGoogleTarget('en-US')).toBe('en');
  });
});

describe('Google adapter', () => {
  it('sends correct request and parses response', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: { translations: [{ translatedText: '你好', detectedSourceLanguage: 'en' }] },
      }),
    );
    const provider = createGoogleProvider({ fetchImpl });

    const result = await provider.translate(
      { text: 'hello', from: 'auto', to: 'zh-CN' },
      { id: 'google', apiKey: 'test-key' },
    );

    expect(result.text).toBe('你好');
    expect(result.detectedSourceLang).toBe('en');
    expect(result.providerId).toBe('google');

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('translation.googleapis.com');
    expect(url).not.toContain('test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    const payload = JSON.parse((init as RequestInit).body as string);
    expect(payload).toMatchObject({ q: 'hello', target: 'zh-CN', format: 'text' });
    expect(payload.source).toBeUndefined(); // auto => omitted
  });

  it('includes source when not auto', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ data: { translations: [{ translatedText: 'hi' }] } }),
    );
    const provider = createGoogleProvider({ fetchImpl });
    await provider.translate(
      { text: '你好', from: 'zh-CN', to: 'en' },
      { id: 'google', apiKey: 'k' },
    );
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(call[1].body as string);
    expect(payload.source).toBe('zh-CN');
  });

  it('throws on HTTP error with message', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'bad key' } }, false, 403),
    );
    const provider = createGoogleProvider({ fetchImpl });
    await expect(
      provider.translate({ text: 'x', from: 'auto', to: 'en' }, { id: 'google', apiKey: 'k' }),
    ).rejects.toThrow(/403.*bad key/);
  });
});
