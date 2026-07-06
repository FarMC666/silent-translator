/**
 * Translation orchestrator (docs/PLAN.md §5 / §6).
 *
 * Single entry point used by the side panel (M2) and the background worker
 * (M5). It resolves the provider config from storage, ensures host permission,
 * and dispatches to the provider adapter — the caller never touches classic/AI
 * specifics. The registry is injectable for testing.
 */

import { loadState } from './storage';
import { resolveTargetLang } from './language';
import { ensureHostPermission } from './permissions';
import { getRegistry } from '@/providers';
import type { ProviderRegistry, TranslationResult, SourceLang, LangCode } from '@/providers/types';

export interface TranslateOptions {
  text: string;
  providerId: string;
  from?: SourceLang;
  to?: LangCode;
  signal?: AbortSignal;
  /** Skip the host-permission prompt (e.g. when already granted). */
  requestPermission?: boolean;
  registry?: ProviderRegistry;
  browserLang?: string;
}

export class TranslateError extends Error {}

export async function translate(opts: TranslateOptions): Promise<TranslationResult> {
  const text = opts.text.trim();
  if (!text) throw new TranslateError('没有可翻译的文本');

  const state = await loadState();
  const registry = opts.registry ?? getRegistry();

  const provider = registry.get(opts.providerId);
  if (!provider) throw new TranslateError(`未找到服务商: ${opts.providerId}`);

  const cfg = state.providers.find((p) => p.id === opts.providerId);
  if (!cfg) throw new TranslateError('该服务商尚未配置，请先在设置中填写。');
  if (provider.meta.requiresApiKey && !cfg.apiKey) {
    throw new TranslateError('缺少 API Key，请先在设置中填写。');
  }

  const to =
    opts.to ??
    resolveTargetLang(state.settings, opts.browserLang ?? navigator.language ?? 'en');
  const from = opts.from ?? state.settings.sourceLang;

  const endpoint = cfg.endpoint || provider.meta.defaultEndpoint;
  if (endpoint && opts.requestPermission !== false) {
    const ok = await ensureHostPermission(endpoint);
    if (!ok) throw new TranslateError('未授权访问该服务商域名。');
  }

  return provider.translate({ text, from, to, signal: opts.signal }, cfg);
}
