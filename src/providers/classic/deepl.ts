/**
 * DeepL adapter (docs/PLAN.md §6, classic).
 *
 * Language is controlled by API params (target_lang / source_lang). fetch is
 * injectable so the adapter is unit-testable without network (deepl.test.ts).
 *
 * API: POST {endpoint}
 *   header Authorization: DeepL-Auth-Key {apiKey}
 *   body (form): text, target_lang, [source_lang]
 *   response: { translations: [{ detected_source_language, text }] }
 */

import type {
  ProviderConfig,
  ProviderMeta,
  TranslationProvider,
  TranslationRequest,
  TranslationResult,
} from '../types';

const DEEPL_FREE = 'https://api-free.deepl.com/v2/translate';
const DEEPL_PRO = 'https://api.deepl.com/v2/translate';

export const DEEPL_META: ProviderMeta = {
  id: 'deepl',
  displayName: 'DeepL',
  kind: 'classic',
  builtin: true,
  defaultEndpoint: DEEPL_FREE,
  requiresApiKey: true,
  supportsAutoDetect: true,
  configSchema: [
    { key: 'apiKey', label: 'API Key', type: 'password', required: true },
    {
      key: 'endpoint',
      label: 'Endpoint',
      type: 'select',
      required: true,
      options: [
        { value: DEEPL_FREE, label: 'Free (api-free.deepl.com)' },
        { value: DEEPL_PRO, label: 'Pro (api.deepl.com)' },
      ],
      helper: 'helperDeepLEndpoint',
    },
  ],
};

/** Map a BCP-47 code to a DeepL target language code (uppercase). */
export function toDeepLTarget(code: string): string {
  const c = code.toLowerCase();
  if (c === 'zh-cn' || c === 'zh' || c.startsWith('zh-hans')) return 'ZH';
  if (c === 'zh-tw' || c.startsWith('zh-hant')) return 'ZH'; // DeepL has one ZH target
  if (c === 'en' || c === 'en-us') return 'EN-US';
  if (c === 'en-gb') return 'EN-GB';
  if (c === 'pt' || c === 'pt-br') return 'PT-BR';
  return c.split('-')[0].toUpperCase();
}

export function toDeepLSource(code: string): string | undefined {
  if (code === 'auto') return undefined;
  return toDeepLTarget(code).split('-')[0]; // source has no regional variants
}

interface DeepLResponse {
  translations?: Array<{ detected_source_language?: string; text?: string }>;
  message?: string;
}

export interface AdapterDeps {
  fetchImpl?: typeof fetch;
}

export function createDeepLProvider(deps: AdapterDeps = {}): TranslationProvider {
  const doFetch = deps.fetchImpl ?? fetch;

  return {
    meta: DEEPL_META,
    listLanguages: () => 'any',
    async translate(req: TranslationRequest, cfg: ProviderConfig): Promise<TranslationResult> {
      if (!cfg.apiKey) throw new Error('DeepL: 缺少 API Key');
      const endpoint = cfg.endpoint || DEEPL_FREE;

      const body = new URLSearchParams();
      body.set('text', req.text);
      body.set('target_lang', toDeepLTarget(req.to));
      const src = toDeepLSource(req.from);
      if (src) body.set('source_lang', src);

      const res = await doFetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `DeepL-Auth-Key ${cfg.apiKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: req.signal,
      });

      const data = (await res.json().catch(() => ({}))) as DeepLResponse;
      if (!res.ok) {
        throw new Error(`DeepL 请求失败 (${res.status})${data.message ? `: ${data.message}` : ''}`);
      }
      const first = data.translations?.[0];
      if (!first?.text) throw new Error('DeepL: 响应为空');

      return {
        text: first.text,
        detectedSourceLang: first.detected_source_language?.toLowerCase(),
        providerId: DEEPL_META.id,
      };
    },
  };
}
