import { describe, it, expect, vi } from 'vitest';
import { createOpenAICompatibleProvider } from './openai-compatible';
import { createClaudeProvider } from './claude';
import { createGeminiProvider } from './gemini';
import type { TranslationProvider } from '../types';

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response;
}

const OPENAI_SPEC = {
  id: 'openai',
  displayName: 'ChatGPT',
  defaultEndpoint: 'https://api.openai.com/v1/chat/completions',
  defaultModel: 'gpt-4o-mini',
};

/** Extract the request body JSON from the first fetch call. */
function bodyOf(fetchImpl: ReturnType<typeof vi.fn>): any {
  const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  return JSON.parse(init.body as string);
}

describe('OpenAI-compatible adapter', () => {
  it('injects target language into the system prompt and parses content', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: '你好' } }] }),
    );
    const provider = createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl });

    const result = await provider.translate(
      { text: 'hello', from: 'auto', to: 'zh-CN' },
      { id: 'openai', apiKey: 'k' },
    );

    expect(result.text).toBe('你好');
    expect(result.providerId).toBe('openai');
    const body = bodyOf(fetchImpl);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('zh-CN'); // target language is injected
    expect(body.messages[1]).toEqual({ role: 'user', content: 'hello' });
    expect(body.model).toBe('gpt-4o-mini');
  });

  it('switches language with NO code change — only the prompt variable differs', async () => {
    const make = (content: string) =>
      vi.fn(async () => jsonResponse({ choices: [{ message: { content } }] }));

    const f1 = make('こんにちは');
    await createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl: f1 }).translate(
      { text: 'hi', from: 'auto', to: 'ja' },
      { id: 'openai', apiKey: 'k' },
    );
    const f2 = make('Hallo');
    await createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl: f2 }).translate(
      { text: 'hi', from: 'auto', to: 'de' },
      { id: 'openai', apiKey: 'k' },
    );

    expect(bodyOf(f1).messages[0].content).toContain('ja');
    expect(bodyOf(f2).messages[0].content).toContain('de');
  });

  it('forwards the AbortSignal to fetch', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'x' } }] }),
    );
    const controller = new AbortController();
    await createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl }).translate(
      { text: 'a', from: 'auto', to: 'en', signal: controller.signal },
      { id: 'openai', apiKey: 'k' },
    );
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBe(controller.signal);
  });

  it('uses a custom model and endpoint when configured', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'x' } }] }),
    );
    await createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl }).translate(
      { text: 'a', from: 'auto', to: 'en' },
      {
        id: 'openai',
        apiKey: 'k',
        model: 'gpt-4o',
        endpoint: 'https://proxy.local/v1/chat/completions',
      },
    );
    const [url] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://proxy.local/v1/chat/completions');
    expect(bodyOf(fetchImpl).model).toBe('gpt-4o');
  });

  it('throws on HTTP error', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { message: 'rate' } }, false, 429));
    const provider = createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl });
    await expect(
      provider.translate({ text: 'a', from: 'auto', to: 'en' }, { id: 'openai', apiKey: 'k' }),
    ).rejects.toThrow(/429.*rate/);
  });

  it('respects a user-overridden system prompt', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'x' } }] }),
    );
    await createOpenAICompatibleProvider(OPENAI_SPEC, { fetchImpl }).translate(
      { text: 'a', from: 'auto', to: 'en' },
      { id: 'openai', apiKey: 'k', systemPrompt: 'Custom to {{targetLang}} only.' },
    );
    expect(bodyOf(fetchImpl).messages[0].content).toBe('Custom to en only.');
  });
});

describe('Claude adapter', () => {
  it('sends system field + user message and parses text block', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ content: [{ type: 'text', text: '你好' }] }),
    );
    const provider = createClaudeProvider({ fetchImpl });
    const result = await provider.translate(
      { text: 'hello', from: 'auto', to: 'zh-CN' },
      { id: 'claude', apiKey: 'sk-ant' },
    );

    expect(result.text).toBe('你好');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('api.anthropic.com');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant');
    const body = JSON.parse(init.body as string);
    expect(body.system).toContain('zh-CN');
    expect(body.messages).toEqual([{ role: 'user', content: 'hello' }]);
  });

  it('throws on empty content', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ content: [] }));
    await expect(
      createClaudeProvider({ fetchImpl }).translate(
        { text: 'a', from: 'auto', to: 'en' },
        { id: 'claude', apiKey: 'k' },
      ),
    ).rejects.toThrow(/响应为空/);
  });
});

describe('Gemini adapter', () => {
  it('nests model in URL, sends systemInstruction, parses parts', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ candidates: [{ content: { parts: [{ text: '你好' }] } }] }),
    );
    const result = await createGeminiProvider({ fetchImpl }).translate(
      { text: 'hello', from: 'auto', to: 'zh-CN' },
      { id: 'gemini', apiKey: 'gk' },
    );

    expect(result.text).toBe('你好');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('gemini-3.5-flash:generateContent');
    expect(url).not.toContain('gk');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('gk');
    const body = JSON.parse(init.body as string);
    expect(body.systemInstruction.parts[0].text).toContain('zh-CN');
    expect(body.contents[0].parts[0].text).toBe('hello');
  });
});

describe('every built-in AI provider exposes kind ai', () => {
  it('claude / gemini / openai-compatible', () => {
    const ai: TranslationProvider[] = [
      createClaudeProvider(),
      createGeminiProvider(),
      createOpenAICompatibleProvider(OPENAI_SPEC),
    ];
    for (const p of ai) expect(p.meta.kind).toBe('ai');
  });
});
