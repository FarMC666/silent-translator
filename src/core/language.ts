/**
 * Default target-language logic (docs/PLAN.md §8).
 *
 * Rule: if the user has never set a target language, fall back to the browser
 * UI language; once set manually, the user's choice always wins.
 *
 * Kept as pure functions (browser language injected) so they are unit-testable
 * without a browser (see language.test.ts).
 */

import type { AppSettings, LangCode } from '@/shared/types';

const FALLBACK_LANG: LangCode = 'en';

/** Normalize a raw locale (e.g. 'zh', 'en-US') to a supported BCP-47 code. */
export function normalizeLang(raw: string | undefined | null): LangCode {
  if (!raw) return FALLBACK_LANG;
  const lower = raw.trim().toLowerCase();
  if (!lower) return FALLBACK_LANG;

  // Chinese variants: default bare 'zh' to Simplified.
  if (lower === 'zh' || lower.startsWith('zh-hans') || lower === 'zh-cn') return 'zh-CN';
  if (lower.startsWith('zh-hant') || lower === 'zh-tw' || lower === 'zh-hk') return 'zh-TW';

  // Otherwise keep the primary subtag (e.g. 'en-US' -> 'en').
  return lower.split('-')[0];
}

/**
 * Resolve the effective target language.
 * @param settings current app settings
 * @param browserLang chrome.i18n.getUILanguage() / navigator.language (injected)
 */
export function resolveTargetLang(
  settings: Pick<AppSettings, 'targetLang' | 'targetLangUserSet'>,
  browserLang: string,
): LangCode {
  if (settings.targetLangUserSet && settings.targetLang) {
    return settings.targetLang; // explicit user choice wins
  }
  return normalizeLang(browserLang);
}

/** Patch to apply when the user explicitly picks a target language (§8). */
export function markTargetLangUserSet(lang: LangCode): Pick<
  AppSettings,
  'targetLang' | 'targetLangUserSet'
> {
  return { targetLang: lang, targetLangUserSet: true };
}

export { FALLBACK_LANG };
