/**
 * Claude (Anthropic Messages API) adapter (docs/PLAN.md §6, AI).
 *
 * Language switching via rendered System Prompt (§9). Anthropic uses a distinct
 * shape: system is a top-level field, x-api-key header, max_tokens required.
 *
 * API: POST {endpoint}
 *   headers: x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access
 *   body: { model, system, max_tokens, messages: [{role:user, content}] }
 *   response: { content: [{ type:'text', text }] }
 */

import type {
  ProviderConfig,
  ProviderMeta,
  TranslationProvider,
  TranslationRequest,
  TranslationResult,
} from '../types';
import { aiConfigSchema, cleanOutput, systemPromptFor, type AdapterDeps } from './shared';

const DEFAULT_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODEL = 'claude-sonnet-5';
const ANTHROPIC_VERSION = '2023-06-01';

interface ClaudeResponse {
  content?: Array<{ type?: string; text?: string }>;
  error?: { message?: string };
}

export const CLAUDE_META: ProviderMeta = {
  id: 'claude',
  displayName: 'Claude',
  kind: 'ai',
  builtin: true,
  defaultEndpoint: DEFAULT_ENDPOINT,
  requiresApiKey: true,
  supportsAutoDetect: true,
  configSchema: aiConfigSchema(DEFAULT_MODEL),
};

export function createClaudeProvider(deps: AdapterDeps = {}): TranslationProvider {
  const doFetch = deps.fetchImpl ?? fetch;

  return {
    meta: CLAUDE_META,
    listLanguages: () => 'any',
    async translate(req: TranslationRequest, cfg: ProviderConfig): Promise<TranslationResult> {
      if (!cfg.apiKey) throw new Error('Claude: 缺少 API Key');
      const endpoint = cfg.endpoint || DEFAULT_ENDPOINT;
      const model = cfg.model || DEFAULT_MODEL;

      const res = await doFetch(endpoint, {
        method: 'POST',
        headers: {
          'x-api-key': cfg.apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          'anthropic-dangerous-direct-browser-access': 'true',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          system: systemPromptFor(req, cfg),
          messages: [{ role: 'user', content: req.text }],
        }),
        signal: req.signal,
      });

      const data = (await res.json().catch(() => ({}))) as ClaudeResponse;
      if (!res.ok) {
        throw new Error(
          `Claude 请求失败 (${res.status})${data.error?.message ? `: ${data.error.message}` : ''}`,
        );
      }
      const text = data.content?.find((b) => b.type === 'text')?.text ?? data.content?.[0]?.text;
      if (!text) throw new Error('Claude: 响应为空');

      return { text: cleanOutput(text), providerId: CLAUDE_META.id };
    },
  };
}
