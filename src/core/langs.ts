/**
 * Common language options for selectors (docs/PLAN.md §5.3 / M4).
 * Kept small and shared so side panel and options stay consistent.
 */

import type { LangCode } from '@/shared/types';

export interface LangOption {
  code: LangCode;
  label: string;
}

export const TARGET_LANGS: LangOption[] = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'es', label: 'Español' },
  { code: 'ru', label: 'Русский' },
  { code: 'pt', label: 'Português' },
];

/** i18n key for the "auto-detect" language option label. */
export const AUTO_DETECT_KEY = 'autoDetect';

export function labelFor(code: string): string {
  if (code === 'auto') return AUTO_DETECT_KEY; // resolved via i18n at render time
  return TARGET_LANGS.find((l) => l.code === code)?.label ?? code;
}

/** Source options include auto-detect as the first entry (§5.3). */
export const SOURCE_LANGS: LangOption[] = [{ code: 'auto', label: AUTO_DETECT_KEY }, ...TARGET_LANGS];
