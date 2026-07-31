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

/** i18n shorthand (safe fallbacks for test contexts without chrome.i18n). */
function t(name: string, substitutions?: string | string[]): string {
  if (typeof chrome !== 'undefined' && chrome.i18n) {
    return chrome.i18n.getMessage(name, substitutions) || name;
  }
  return name;
}

export async function translate(opts: TranslateOptions): Promise<TranslationResult> {
  const text = opts.text.trim();
  if (!text) throw new TranslateError(t('errorNoText'));

  const state = await loadState();
  const registry = opts.registry ?? getRegistry();

  const provider = registry.get(opts.providerId);
  if (!provider) throw new TranslateError(t('errorProviderNotFound', [opts.providerId]));

  const cfg = state.providers.find((p) => p.id === opts.providerId);
  if (!cfg) throw new TranslateError(t('errorProviderNotConfigured'));
  if (provider.meta.requiresApiKey && !cfg.apiKey) {
    throw new TranslateError(t('errorMissingApiKey'));
  }

  const to =
    opts.to ??
    resolveTargetLang(state.settings, opts.browserLang ?? navigator.language ?? 'en');
  const from = opts.from ?? state.settings.sourceLang;

  const endpoint = cfg.endpoint || provider.meta.defaultEndpoint;
  if (endpoint && opts.requestPermission !== false) {
    const ok = await ensureHostPermission(endpoint);
    if (!ok) throw new TranslateError(t('errorHostNotGranted'));
  }

  return provider.translate({ text, from, to, signal: opts.signal }, cfg);
}

/**
 * Pre-authorize a provider's host permission from a user-gesture context
 * (e.g. options page save button). Call this after saving an API key so
 * the user doesn't encounter a permission error during subsequent
 * selection translation via the context menu.
 */
export async function preAuthorizeProvider(providerId: string): Promise<boolean> {
  const registry = getRegistry();
  const provider = registry.get(providerId);
  if (!provider) return false;

  const state = await loadState();
  const cfg = state.providers.find((p) => p.id === providerId);
  const endpoint = cfg?.endpoint || provider.meta.defaultEndpoint;
  if (!endpoint) return true; // no endpoint to authorize

  return ensureHostPermission(endpoint);
}
