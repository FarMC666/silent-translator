/**
 * Shadow-DOM Toast (docs/PLAN.md §5.2 / §10).
 *
 * "Quiet by default": small, low-elevation, anchored near the selection, enters
 * with translateY+opacity and exits faster (§7 exit-faster-than-enter), fully
 * skipped under prefers-reduced-motion. It never steals focus (aria-live=polite,
 * §8 toast-accessibility), and closes on Esc / outside click / the close button.
 * Rendered inside a Shadow DOM so the host page's CSS cannot affect it and
 * vice-versa (§11 isolation). Singleton — re-invoking replaces it.
 *
 * Refactored v0.3.0: CSS extracted to toast.css (inlined at build time);
 * HTML building split into focused helper functions; state encapsulated in
 * a closure-backed singleton instead of module-level mutable variables.
 */

import type { ToastData, ToastContext, ToastI18n, SourceLang, LangCode } from '@/shared/types';
import { SOURCE_LANGS, TARGET_LANGS, labelFor } from '@/core/langs';
import toastStyles from './toast.css?inline';

// ---- Constants ----

const HOST_ID = 'silent-translator-toast-host';
const MARGIN = 12;
const TOAST_W = 320;
const EST_H = 170;

// ---- Types ----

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

// ---- Position computation (pure, exported for testing) ----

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
    return { left: Math.max(MARGIN, vp.width - size.w - MARGIN), top: MARGIN };
  }
  let left = anchor.left;
  left = Math.min(left, vp.width - size.w - MARGIN);
  left = Math.max(MARGIN, left);

  let top = anchor.bottom + 8;
  if (top + size.h > vp.height - MARGIN) {
    top = anchor.top - size.h - 8;
  }
  top = Math.max(MARGIN, Math.min(top, vp.height - size.h - MARGIN));
  return { left, top };
}

// ---- Helper: reduced-motion check ----

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

// ---- HTML builders (stateless) ----

function buildSourceSelect(currentLang: SourceLang, i18n: ToastI18n): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', i18n.sourceLang);
  for (const l of SOURCE_LANGS) {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.code === 'auto' ? i18n.autoDetect : l.label;
    if (l.code === currentLang) opt.selected = true;
    sel.appendChild(opt);
  }
  return sel;
}

function buildTargetSelect(currentLang: LangCode, i18n: ToastI18n): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', i18n.targetLang);
  for (const l of TARGET_LANGS) {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.label;
    if (l.code === currentLang) opt.selected = true;
    sel.appendChild(opt);
  }
  return sel;
}

function buildLangBar(sourceLang: SourceLang, targetLang: LangCode, i18n: ToastI18n): HTMLDivElement {
  const bar = document.createElement('div');
  bar.className = 'langbar';

  const arrow = document.createElement('span');
  arrow.className = 'arrow';
  arrow.textContent = '→';

  bar.append(buildSourceSelect(sourceLang, i18n), arrow, buildTargetSelect(targetLang, i18n));
  return bar;
}

function buildProviderSelect(
  providers: ToastContext['providers'],
  currentProviderId: string,
  i18n: ToastI18n,
): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', i18n.provider);
  for (const p of providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.displayName;
    if (p.id === currentProviderId) opt.selected = true;
    sel.appendChild(opt);
  }
  return sel;
}

function buildProviderBar(
  providers: ToastContext['providers'],
  currentProviderId: string,
  i18n: ToastI18n,
): HTMLDivElement {
  const bar = document.createElement('div');
  bar.className = 'providerbar';
  bar.appendChild(buildProviderSelect(providers, currentProviderId, i18n));
  return bar;
}

function buildCloseButton(onDismiss: () => void, i18n: ToastI18n): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'close';
  btn.setAttribute('aria-label', i18n.close);
  btn.textContent = '×';
  btn.addEventListener('click', onDismiss);
  return btn;
}

function buildBody(data: ToastData, i18n: ToastI18n): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'body-wrap';

  if (data.state === 'loading') {
    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');
    el.appendChild(spinner);
  } else if (data.state === 'error') {
    const msg = document.createElement('div');
    msg.className = 'text err';
    msg.textContent = data.message ?? i18n.translateFailed;
    el.appendChild(msg);
  } else {
    if (data.detectedSourceLang) {
      const detectedEl = document.createElement('div');
      detectedEl.className = 'detected';
      detectedEl.textContent = i18n.detectedLang.replace('$LANG$', labelFor(data.detectedSourceLang));
      el.appendChild(detectedEl);
    }
    const textEl = document.createElement('div');
    textEl.className = 'text';
    textEl.textContent = data.text ?? '';
    el.appendChild(textEl);
  }
  return el;
}

// ---- Toast singleton state (closure-encapsulated) ----

interface ToastState {
  sourceLang: SourceLang;
  targetLang: LangCode;
  providerId: string;
  originalText: string;
}

let _state: ToastState = { sourceLang: 'auto', targetLang: 'en', providerId: '', originalText: '' };
let _host: HTMLElement | undefined;
let _onDocClick: ((e: MouseEvent) => void) | undefined;
let _onKey: ((e: KeyboardEvent) => void) | undefined;

// ---- Public API ----

export function destroyToast(): void {
  if (_onDocClick) document.removeEventListener('mousedown', _onDocClick, true);
  if (_onKey) document.removeEventListener('keydown', _onKey, true);
  _onDocClick = undefined;
  _onKey = undefined;
  _host?.remove();
  _host = undefined;
}

/**
 * Show (or replace) the toast with the given data, anchored near a selection rect.
 * @param context optional ToastContext — when provided the toast renders language
 *   and provider selectors so the user can change them on-the-fly.
 */
export function showToast(data: ToastData, anchor: DOMRect | null, context?: ToastContext): void {
  destroyToast();

  // Persist contextual state so selectors keep their values across
  // loading → result transitions triggered by the background worker.
  if (context) {
    _state = {
      sourceLang: context.sourceLang,
      targetLang: context.targetLang,
      providerId: context.currentProviderId,
      originalText: context.originalText,
    };
  }

  // Resolve i18n (from context or use English fallbacks)
  const i18n: ToastI18n = context?.i18n ?? {
    sourceLang: 'Source language',
    targetLang: 'Target language',
    provider: 'Translation provider',
    close: 'Close',
    translateFailed: 'Translation failed',
    detectedLang: 'Detected source language: $LANG$',
    autoDetect: 'Auto-detect',
  };

  // ---- Build DOM ----
  _host = document.createElement('div');
  _host.id = HOST_ID;
  const shadow = _host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = toastStyles;
  shadow.appendChild(style);

  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');

  // Header: lang bar + close button
  const head = document.createElement('div');
  head.className = 'head';

  // Dismiss function (needs access to card for exit animation)
  const dismiss = () => {
    const c = shadow.querySelector('.card');
    if (!c || reducedMotion()) return destroyToast();
    c.classList.remove('show');
    c.classList.add('hide');
    window.setTimeout(destroyToast, 130);
  };

  const langBar = buildLangBar(_state.sourceLang, _state.targetLang, i18n);
  const closeBtn = buildCloseButton(dismiss, i18n);
  head.append(langBar, closeBtn);

  // Provider bar
  let provBar: HTMLDivElement | undefined;
  if (context) {
    provBar = buildProviderBar(context.providers, _state.providerId, i18n);
  }

  // Body
  const bodyEl = buildBody(data, i18n);

  card.append(head);
  if (provBar) card.appendChild(provBar);
  card.appendChild(bodyEl);
  shadow.appendChild(card);
  document.documentElement.appendChild(_host);

  // ---- Wire re-translate handler ----
  if (context) {
    const srcSelect = langBar.querySelector('select:first-child') as HTMLSelectElement;
    const tgtSelect = langBar.querySelector('select:last-child') as HTMLSelectElement;
    const provSelect = provBar!.querySelector('select') as HTMLSelectElement;

    const triggerReTranslate = () => {
      if (!_state.originalText) return;
      chrome.runtime.sendMessage({
        type: 'RECONFIGURE_AND_TRANSLATE',
        text: _state.originalText,
        providerId: provSelect.value,
        from: srcSelect.value as SourceLang,
        to: tgtSelect.value,
      }).catch(() => {
        /* background may be unavailable — ignore */
      });
    };

    srcSelect.addEventListener('change', () => {
      _state.sourceLang = srcSelect.value as SourceLang;
      triggerReTranslate();
    });
    tgtSelect.addEventListener('change', () => {
      _state.targetLang = tgtSelect.value;
      triggerReTranslate();
    });
    provSelect.addEventListener('change', () => {
      _state.providerId = provSelect.value;
      triggerReTranslate();
    });
  }

  // ---- Positioning (two-pass: estimate first, then clamp with real size) ----
  const vp = { width: window.innerWidth, height: window.innerHeight };
  const pos = computeToastPosition(anchor, vp);
  card.style.left = `${pos.left}px`;
  card.style.top = `${pos.top}px`;

  const rect = card.getBoundingClientRect();
  const pos2 = computeToastPosition(anchor, vp, { w: rect.width, h: rect.height });
  card.style.left = `${pos2.left}px`;
  card.style.top = `${pos2.top}px`;

  // ---- Enter animation ----
  requestAnimationFrame(() => card.classList.add('show'));

  // ---- Global dismiss listeners ----
  _onKey = (e) => {
    if (e.key === 'Escape') dismiss();
  };
  _onDocClick = (e) => {
    if (e.target !== _host) dismiss();
  };
  document.addEventListener('keydown', _onKey, true);
  document.addEventListener('mousedown', _onDocClick, true);
}
