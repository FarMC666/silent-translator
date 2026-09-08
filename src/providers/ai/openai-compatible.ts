/**
 * OpenAI-compatible chat-completions adapter (docs/PLAN.md §6, AI).
 *
 * Covers ChatGPT, DeepSeek, and Doubao (Volcengine Ark) — all speak the same
 * /chat/completions shape with a Bearer key. Language switching is done purely
 * via the rendered System Prompt (§9); no code path per language.
 *
 * API: POST {endpoint}
 *   header Authorization: Bearer {apiKey}
 *   body: { model, messages: [{role:system}, {role:user}], stream:false }
 *   response: { choices: [{ message: { content } }] }
 */

import type {
  ProviderConfig,
  ProviderMeta,
  TranslationProvider,
  TranslationRequest,
  TranslationResult,
} from '../types';
import { aiConfigSchema, cleanOutput, systemPromptFor, type AdapterDeps } from './shared';

export interface OpenAICompatSpec {
  id: string;
  displayName: string;
  defaultEndpoint: string;
  defaultModel: string;
  builtin?: boolean;
}

interface ChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
}

export function openAICompatMeta(spec: OpenAICompatSpec): ProviderMeta {
  return {
    id: spec.id,
    displayName: spec.displayName,
    kind: 'ai',
    builtin: spec.builtin ?? true,
    defaultEndpoint: spec.defaultEndpoint,
    requiresApiKey: true,
    supportsAutoDetect: true,
    configSchema: aiConfigSchema(spec.defaultModel),
  };
}

export function createOpenAICompatibleProvider(
  spec: OpenAICompatSpec,
  deps: AdapterDeps = {},
): TranslationProvider {
  const doFetch = deps.fetchImpl ?? fetch;
  const meta = openAICompatMeta(spec);

  return {
    meta,
    listLanguages: () => 'any',
    async translate(req: TranslationRequest, cfg: ProviderConfig): Promise<TranslationResult> {
      if (!cfg.apiKey) throw new Error(`${spec.displayName}: 缺少 API Key`);
      const endpoint = cfg.endpoint || spec.defaultEndpoint;
      const model = cfg.model || spec.defaultModel;

      const res = await doFetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            { role: 'system', content: systemPromptFor(req, cfg) },
            { role: 'user', content: req.text },
          ],
        }),
        signal: req.signal,
      });

      const data = (await res.json().catch(() => ({}))) as ChatResponse;
      if (!res.ok) {
        throw new Error(
          `${spec.displayName} 请求失败 (${res.status})${
            data.error?.message ? `: ${data.error.message}` : ''
          }`,
        );
      }
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error(`${spec.displayName}: 响应为空`);

      return { text: cleanOutput(content), providerId: spec.id };
    },
  };
}
