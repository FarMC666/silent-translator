/**
 * Google Cloud Translation (v2) adapter (docs/PLAN.md §6, classic).
 *
 * Language is controlled by API params (target / source). fetch is injectable
 * for unit testing (google.test.ts).
 *
 * API: POST {endpoint}
 *   header x-goog-api-key: {apiKey}
 *   body (json): { q, target, [source], format: 'text' }
 *   response: { data: { translations: [{ translatedText, detectedSourceLanguage }] } }
 */

import type {
  ProviderConfig,
  ProviderMeta,
  TranslationProvider,
  TranslationRequest,
  TranslationResult,
} from '../types';

const GOOGLE_V2 = 'https://translation.googleapis.com/language/translate/v2';

export const GOOGLE_META: ProviderMeta = {
  id: 'google',
  displayName: 'Google Translate',
  kind: 'classic',
  builtin: true,
  defaultEndpoint: GOOGLE_V2,
  requiresApiKey: true,
  supportsAutoDetect: true,
  configSchema: [
    { key: 'apiKey', label: 'API Key', type: 'password', required: true },
    {
      key: 'endpoint',
      label: 'Endpoint',
      type: 'url',
      placeholder: GOOGLE_V2,
      helper: 'helperGoogleEndpoint',
    },
  ],
};

/** Map a BCP-47 code to a Google target code. */
export function toGoogleTarget(code: string): string {
  const c = code.toLowerCase();
  if (c === 'zh' || c === 'zh-cn' || c.startsWith('zh-hans')) return 'zh-CN';
  if (c === 'zh-tw' || c.startsWith('zh-hant')) return 'zh-TW';
  return c.split('-')[0];
}

interface GoogleResponse {
  data?: { translations?: Array<{ translatedText?: string; detectedSourceLanguage?: string }> };
  error?: { message?: string };
}

export interface AdapterDeps {
  fetchImpl?: typeof fetch;
}

export function createGoogleProvider(deps: AdapterDeps = {}): TranslationProvider {
  const doFetch = deps.fetchImpl ?? fetch;

  return {
    meta: GOOGLE_META,
    listLanguages: () => 'any',
    async translate(req: TranslationRequest, cfg: ProviderConfig): Promise<TranslationResult> {
      if (!cfg.apiKey) throw new Error('Google: 缺少 API Key');
      const url = cfg.endpoint || GOOGLE_V2;

      const payload: Record<string, string> = {
        q: req.text,
        target: toGoogleTarget(req.to),
        format: 'text',
      };
      if (req.from !== 'auto') payload.source = toGoogleTarget(req.from);

      const res = await doFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.apiKey,
        },
        body: JSON.stringify(payload),
        signal: req.signal,
      });

      const data = (await res.json().catch(() => ({}))) as GoogleResponse;
      if (!res.ok) {
        throw new Error(
          `Google 请求失败 (${res.status})${data.error?.message ? `: ${data.error.message}` : ''}`,
        );
      }
      const first = data.data?.translations?.[0];
      if (!first?.translatedText) throw new Error('Google: 响应为空');

      return {
        text: first.translatedText,
        detectedSourceLang: first.detectedSourceLanguage?.toLowerCase(),
        providerId: GOOGLE_META.id,
      };
    },
  };
}
