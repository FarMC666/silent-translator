/**
 * Theme application and system-theme synchronization.
 *
 * The stored preference is `settings.theme: ThemePref` ('system' | 'light' |
 * 'dark'). CSS in styles/tokens.css keys off a concrete `data-theme` attribute
 * on <html>, so 'system' is resolved to light/dark here at runtime. Inline
 * scripts are forbidden by CSP, so this runs from the bundled entry on mount.
 */

import type { ThemePref } from '@/shared/types';

export type ResolvedTheme = 'light' | 'dark';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Resolve a preference to a concrete theme, honoring the OS for 'system'. */
export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return typeof matchMedia !== 'undefined' && matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

/** Apply a preference by setting data-theme on <html>. Returns the resolved theme. */
export function applyTheme(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref);
  document.documentElement.dataset.theme = resolved;
  return resolved;
}

/**
 * Re-apply whenever the OS scheme changes, but only while the current
 * preference is 'system'. Returns an unsubscribe function.
 */
export function watchSystemTheme(getPref: () => ThemePref): () => void {
  if (typeof matchMedia === 'undefined') return () => {};
  const mq = matchMedia(DARK_QUERY);
  const handler = () => {
    if (getPref() === 'system') applyTheme('system');
  };
  mq.addEventListener('change', handler);
  return () => mq.removeEventListener('change', handler);
}
