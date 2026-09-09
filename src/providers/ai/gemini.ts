/**
 * Google Gemini (generateContent) adapter (docs/PLAN.md §6, AI).
 *
 * Language switching via rendered System Prompt (§9), passed as systemInstruction.
 * Gemini authenticates with the x-goog-api-key header and nests the model in the URL.
 *
 * API: POST {base}/models/{model}:generateContent
 *   header x-goog-api-key: {apiKey}
 *   body: { systemInstruction:{parts:[{text}]}, contents:[{role:'user', parts:[{text}]}] }
 *   response: { candidates: [{ content: { parts: [{ text }] } }] }
 */

import type {
  ProviderConfig,
  ProviderMeta,
  TranslationProvider,
  TranslationRequest,
  TranslationResult,
} from '../types';
import { aiConfigSchema, cleanOutput, systemPromptFor, type AdapterDeps } from './shared';

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-3.5-flash';

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { message?: string };
}

export const GEMINI_META: ProviderMeta = {
  id: 'gemini',
  displayName: 'Gemini',
  kind: 'ai',
  builtin: true,
  defaultEndpoint: DEFAULT_BASE,
  requiresApiKey: true,
  supportsAutoDetect: true,
  configSchema: aiConfigSchema(DEFAULT_MODEL),
};

export function createGeminiProvider(deps: AdapterDeps = {}): TranslationProvider {
  const doFetch = deps.fetchImpl ?? fetch;

  return {
    meta: GEMINI_META,
    listLanguages: () => 'any',
    async translate(req: TranslationRequest, cfg: ProviderConfig): Promise<TranslationResult> {
      if (!cfg.apiKey) throw new Error('Gemini: 缺少 API Key');
      const base = cfg.endpoint || DEFAULT_BASE;
      const model = cfg.model || DEFAULT_MODEL;
      const url = `${base}/models/${model}:generateContent`;

      const res = await doFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPromptFor(req, cfg) }] },
          contents: [{ role: 'user', parts: [{ text: req.text }] }],
        }),
        signal: req.signal,
      });

      const data = (await res.json().catch(() => ({}))) as GeminiResponse;
      if (!res.ok) {
        throw new Error(
          `Gemini 请求失败 (${res.status})${data.error?.message ? `: ${data.error.message}` : ''}`,
        );
      }
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
      if (!text) throw new Error('Gemini: 响应为空');

      return { text: cleanOutput(text), providerId: GEMINI_META.id };
    },
  };
}
