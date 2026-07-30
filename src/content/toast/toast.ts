/**
 * Shadow-DOM Toast (docs/PLAN.md §5.2 / §10).
 *
 * "Quiet by default": small, low-elevation, anchored near the selection, enters
 * with translateY+opacity and exits faster (§7 exit-faster-than-enter), fully
 * skipped under prefers-reduced-motion. It never steals focus (aria-live=polite,
 * §8 toast-accessibility), and closes on Esc / outside click / the close button.
 * Rendered inside a Shadow DOM so the host page's CSS cannot affect it and
 * vice-versa (§11 isolation). Singleton — re-invoking replaces it.
 */

import type { ToastData, ToastContext, SourceLang, LangCode } from '@/shared/types';
import { SOURCE_LANGS, TARGET_LANGS, labelFor } from '@/core/langs';

const HOST_ID = 'silent-translator-toast-host';
const MARGIN = 12;
const TOAST_W = 320;
const EST_H = 170;

interface Rect {
  left: number;
  top: number;
  bottom: number;
}
interface Viewport {
  width: number;
  height: number;
}
export interface Pos {
  left: number;
  top: number;
}

/**
 * Compute a viewport-clamped position for the toast. Prefers just below the
 * selection; flips above if it would overflow the bottom. Pure + testable.
 */
export function computeToastPosition(
  anchor: Rect | null,
  vp: Viewport,
  size: { w: number; h: number } = { w: TOAST_W, h: EST_H },
): Pos {
  if (!anchor) {
    // No anchor → top-right corner (unobtrusive).
    return { left: Math.max(MARGIN, vp.width - size.w - MARGIN), top: MARGIN };
  }
  let left = anchor.left;
  left = Math.min(left, vp.width - size.w - MARGIN);
  left = Math.max(MARGIN, left);

  let top = anchor.bottom + 8;
  if (top + size.h > vp.height - MARGIN) {
    top = anchor.top - size.h - 8; // flip above
  }
  top = Math.max(MARGIN, Math.min(top, vp.height - size.h - MARGIN));
  return { left, top };
}

let host: HTMLElement | undefined;
let onDocClick: ((e: MouseEvent) => void) | undefined;
let onKey: ((e: KeyboardEvent) => void) | undefined;

/** Toast contextual state — persisted between re-translations so selectors
 *  keep their values even when the background sends a new SHOW_TOAST. */
let currentCtx: ToastContext | undefined;
let currentSourceLang: SourceLang = 'auto';
let currentTargetLang: LangCode = 'en';
let currentProviderId = '';
let currentOriginalText = '';

export function destroyToast(): void {
  if (onDocClick) document.removeEventListener('mousedown', onDocClick, true);
  if (onKey) document.removeEventListener('keydown', onKey, true);
  onDocClick = onKey = undefined;
  host?.remove();
  host = undefined;
}

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

const STYLE = `
:host { all: initial; }
.card {
  position: fixed;
  z-index: 2147483000;
  width: 320px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding: 12px 14px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC',
    'Microsoft YaHei', sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: #0f172a;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.1);
  opacity: 0;
  transform: translateY(6px);
  transition: opacity 180ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
}
.card.show { opacity: 1; transform: translateY(0); }
.card.hide {
  opacity: 0;
  transform: translateY(6px);
  transition-duration: 120ms;
  transition-timing-function: cubic-bezier(0.4, 0, 1, 1);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 11px;
  color: #64748b;
}
.close {
  cursor: pointer;
  border: none;
  background: none;
  color: #64748b;
  font-size: 14px;
  line-height: 1;
  padding: 2px;
}
.text { white-space: pre-wrap; word-break: break-word; }
.err { color: #dc2626; }
.spinner {
  width: 14px; height: 14px;
  border: 2px solid #e5e7eb;
  border-top-color: #0d9488;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
/* ---- Language & provider selector rows ---- */
.langbar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.langbar select {
  flex: 1;
  min-width: 0;
  max-width: 110px;
  padding: 2px 4px;
  font-size: 11px;
  font-family: inherit;
  color: #0f172a;
  background: #f1f5f9;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  cursor: pointer;
  appearance: auto;
}
.langbar select:focus-visible {
  outline: 2px solid #0d9488;
  outline-offset: 1px;
}
.langbar .arrow {
  flex-shrink: 0;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1;
  user-select: none;
}
.providerbar {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
}
.providerbar select {
  flex: 1;
  min-width: 0;
  padding: 2px 4px;
  font-size: 11px;
  font-family: inherit;
  color: #0f172a;
  background: #f1f5f9;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  cursor: pointer;
  appearance: auto;
}
.providerbar select:focus-visible {
  outline: 2px solid #0d9488;
  outline-offset: 1px;
}
.detected {
  font-size: 11px;
  color: #94a3b8;
  margin-bottom: 4px;
}
@media (prefers-reduced-motion: reduce) {
  .card, .card.show, .card.hide { transition: none; }
  .spinner { animation: none; }
}
@media (prefers-color-scheme: dark) {
  .card { color: #f1f5f9; background: #1e293b; border-color: rgba(255,255,255,0.1);
    box-shadow: 0 4px 12px rgba(0,0,0,0.5); }
  .head, .close { color: #94a3b8; }
  .spinner { border-color: rgba(255,255,255,0.1); border-top-color: #2dd4bf; }
  .err { color: #f87171; }
  .langbar select, .providerbar select {
    color: #f1f5f9;
    background: #334155;
    border-color: rgba(255,255,255,0.1);
  }
  .langbar .arrow { color: #64748b; }
  .detected { color: #64748b; }
}
`;

/** Show (or replace) the toast with the given data, anchored near a selection rect.
 *  @param context optional ToastContext — when provided the toast renders language
 *    and provider selectors so the user can change them on-the-fly. */
export function showToast(data: ToastData, anchor: DOMRect | null, context?: ToastContext): void {
  destroyToast();

  // Store context for re-translation callbacks (preserves user overrides across
  // loading → result transitions).
  if (context) {
    currentCtx = context;
    currentOriginalText = context.originalText;
    currentSourceLang = context.sourceLang;
    currentTargetLang = context.targetLang;
    currentProviderId = context.currentProviderId;
  }

  host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = STYLE;
  shadow.appendChild(style);

  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');

  // ---- Header: language row + provider row ----
  const head = document.createElement('div');
  head.className = 'head';

  // Language bar (row 1): source select → target select · close button
  const langbar = document.createElement('div');
  langbar.className = 'langbar';

  const srcSelect = document.createElement('select');
  srcSelect.setAttribute('aria-label', '源语言');
  for (const l of SOURCE_LANGS) {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.label;
    if (l.code === currentSourceLang) opt.selected = true;
    srcSelect.appendChild(opt);
  }

  const arrow = document.createElement('span');
  arrow.className = 'arrow';
  arrow.textContent = '→';

  const tgtSelect = document.createElement('select');
  tgtSelect.setAttribute('aria-label', '目标语言');
  for (const l of TARGET_LANGS) {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.label;
    if (l.code === currentTargetLang) opt.selected = true;
    tgtSelect.appendChild(opt);
  }

  langbar.append(srcSelect, arrow, tgtSelect);

  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', '关闭');
  close.textContent = '×';
  close.addEventListener('click', () => dismiss());

  head.append(langbar, close);

  // Provider bar (row 2)
  const providerbar = document.createElement('div');
  providerbar.className = 'providerbar';

  const provSelect = document.createElement('select');
  provSelect.setAttribute('aria-label', '翻译服务商');
  if (currentCtx) {
    for (const p of currentCtx.providers) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.displayName;
      if (p.id === currentProviderId) opt.selected = true;
      provSelect.appendChild(opt);
    }
  }
  providerbar.appendChild(provSelect);

  // ---- Body ----
  const bodyEl = document.createElement('div');
  if (data.state === 'loading') {
    bodyEl.className = 'spinner';
    bodyEl.setAttribute('aria-hidden', 'true');
  } else if (data.state === 'error') {
    bodyEl.className = 'text err';
    bodyEl.textContent = data.message ?? '翻译失败';
  } else {
    // Show detected source language as a small label above the translated text
    // (moved here from the old header label since the header now holds selectors).
    if (data.detectedSourceLang) {
      const detectedEl = document.createElement('div');
      detectedEl.className = 'detected';
      detectedEl.textContent = `检测到源语言：${labelFor(data.detectedSourceLang)}`;
      bodyEl.appendChild(detectedEl);
    }
    const textEl = document.createElement('div');
    textEl.className = 'text';
    textEl.textContent = data.text ?? '';
    bodyEl.appendChild(textEl);
  }

  card.append(head, providerbar, bodyEl);
  shadow.appendChild(card);
  document.documentElement.appendChild(host);

  // ---- Wire change handlers (re-translate on any selector change) ----
  const triggerReTranslate = () => {
    if (!currentOriginalText) return;
    chrome.runtime.sendMessage({
      type: 'RECONFIGURE_AND_TRANSLATE',
      text: currentOriginalText,
      providerId: provSelect.value,
      from: srcSelect.value as SourceLang,
      to: tgtSelect.value,
    }).catch(() => {
      /* background may be unavailable — ignore */
    });
  };

  srcSelect.addEventListener('change', () => {
    currentSourceLang = srcSelect.value as SourceLang;
    triggerReTranslate();
  });
  tgtSelect.addEventListener('change', () => {
    currentTargetLang = tgtSelect.value;
    triggerReTranslate();
  });
  provSelect.addEventListener('change', () => {
    currentProviderId = provSelect.value;
    triggerReTranslate();
  });

  // ---- Positioning ----
  const vp = { width: window.innerWidth, height: window.innerHeight };
  const pos = computeToastPosition(anchor, vp);
  card.style.left = `${pos.left}px`;
  card.style.top = `${pos.top}px`;

  // Re-clamp using the actual rendered size now that content has real layout —
  // long translations can be far taller than the default EST_H guess, and
  // without this the card can be positioned so it overflows the viewport.
  const rect = card.getBoundingClientRect();
  const pos2 = computeToastPosition(anchor, vp, { w: rect.width, h: rect.height });
  card.style.left = `${pos2.left}px`;
  card.style.top = `${pos2.top}px`;

  // Enter animation (skipped instantly under reduced motion via CSS).
  requestAnimationFrame(() => card.classList.add('show'));

  onKey = (e) => {
    if (e.key === 'Escape') dismiss();
  };
  onDocClick = (e) => {
    if (e.target !== host) dismiss();
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', onDocClick, true);

  function dismiss() {
    const c = shadow.querySelector('.card');
    if (!c || reducedMotion()) return destroyToast();
    c.classList.remove('show');
    c.classList.add('hide');
    window.setTimeout(destroyToast, 130);
  }
}
