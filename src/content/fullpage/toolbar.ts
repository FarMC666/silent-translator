/**
 * Full-page translation toolbar — Shadow DOM overlay at page top.
 *
 * Renders a sticky toolbar with language selectors, provider picker,
 * translate button, status indicator, and show-original/translated toggle.
 * Communicates with the host page via callbacks.
 */

import { SOURCE_LANGS, TARGET_LANGS } from '@/core/langs';
import type { SourceLang, LangCode, ProviderOption, ToolbarI18n } from '@/shared/types';

export interface ToolbarCallbacks {
  onTranslate: (from: SourceLang, to: LangCode, providerId: string) => void;
  onToggleView: (showOriginal: boolean) => void;
  onClose: () => void;
}

const HOST_ID = 'silent-translator-fullpage-toolbar';

const STYLE = `
:host { all: initial; }
.bar {
  position: fixed;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483001;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 12px;
  margin-top: 8px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 12px;
  color: #0f172a;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.12);
  max-width: calc(100vw - 24px);
}
.bar select {
  padding: 2px 4px;
  font-size: 11px;
  font-family: inherit;
  color: inherit;
  background: #f1f5f9;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  cursor: pointer;
}
.bar select:focus-visible {
  outline: 2px solid #0d9488;
  outline-offset: 1px;
}
.bar .arrow {
  color: #94a3b8;
  font-size: 12px;
  user-select: none;
}
.btn {
  padding: 3px 10px;
  font-size: 11px;
  font-family: inherit;
  font-weight: 500;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}
.btn-primary {
  color: #fff;
  background: #0d9488;
  border-color: #0d9488;
}
.btn-primary:disabled {
  opacity: 0.5;
  cursor: default;
}
.btn-ghost {
  color: #0f172a;
  background: transparent;
}
.sep { width: 1px; height: 18px; background: #e5e7eb; flex-shrink: 0; }
.status {
  font-size: 10px;
  color: #64748b;
  white-space: nowrap;
}
.status.done { color: #16a34a; }
.status.err { color: #dc2626; }
@media (prefers-color-scheme: dark) {
  .bar { color: #f1f5f9; background: #1e293b; border-color: rgba(255,255,255,0.1);
    box-shadow: 0 4px 16px rgba(0,0,0,0.5); }
  .bar select { color: #f1f5f9; background: #334155; border-color: rgba(255,255,255,0.1); }
  .btn-ghost { color: #f1f5f9; }
  .sep { background: rgba(255,255,255,0.1); }
  .status { color: #94a3b8; }
  .status.done { color: #4ade80; }
  .status.err { color: #f87171; }
}
`;

let _host: HTMLElement | undefined;
let _showingOriginal = false;

export function isShowingOriginal(): boolean {
  return _showingOriginal;
}

export function destroyToolbar(): void {
  _host?.remove();
  _host = undefined;
}

export function setStatus(text: string, kind?: 'done' | 'err'): void {
  const el = _host?.shadowRoot?.querySelector('.status');
  if (!el) return;
  el.textContent = text;
  el.className = `status${kind ? ` ${kind}` : ''}`;
}

export function showToolbar(
  sourceLang: SourceLang,
  targetLang: LangCode,
  providers: ProviderOption[],
  currentProviderId: string,
  i18n: ToolbarI18n,
  callbacks: ToolbarCallbacks,
): void {
  destroyToolbar();
  _showingOriginal = false;

  _host = document.createElement('div');
  _host.id = HOST_ID;
  const shadow = _host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = STYLE;
  shadow.appendChild(style);

  const bar = document.createElement('div');
  bar.className = 'bar';

  // Source select
  const srcSel = document.createElement('select');
  srcSel.setAttribute('aria-label', i18n.sourceLang);
  for (const l of SOURCE_LANGS) {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.code === 'auto' ? i18n.autoDetect : l.label;
    if (l.code === sourceLang) opt.selected = true;
    srcSel.appendChild(opt);
  }

  const arrow = document.createElement('span');
  arrow.className = 'arrow';
  arrow.textContent = '→';

  // Target select
  const tgtSel = document.createElement('select');
  tgtSel.setAttribute('aria-label', i18n.targetLang);
  for (const l of TARGET_LANGS) {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.textContent = l.label;
    if (l.code === targetLang) opt.selected = true;
    tgtSel.appendChild(opt);
  }

  // Provider select
  const provSel = document.createElement('select');
  provSel.setAttribute('aria-label', i18n.provider);
  for (const p of providers) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.displayName;
    if (p.id === currentProviderId) opt.selected = true;
    provSel.appendChild(opt);
  }

  // Translate button
  const translateBtn = document.createElement('button');
  translateBtn.className = 'btn btn-primary';
  translateBtn.textContent = i18n.translateBtn;
  translateBtn.addEventListener('click', () => {
    callbacks.onTranslate(
      srcSel.value as SourceLang,
      tgtSel.value as LangCode,
      provSel.value,
    );
  });

  // Toggle button
  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'btn btn-ghost';
  toggleBtn.textContent = i18n.showOriginal;
  toggleBtn.addEventListener('click', () => {
    _showingOriginal = !_showingOriginal;
    toggleBtn.textContent = _showingOriginal ? i18n.showTranslation : i18n.showOriginal;
    callbacks.onToggleView(_showingOriginal);
  });

  // Status text
  const statusEl = document.createElement('span');
  statusEl.className = 'status';

  // Close button
  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn btn-ghost';
  closeBtn.setAttribute('aria-label', i18n.close);
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => {
    callbacks.onClose();
    destroyToolbar();
  });

  bar.append(srcSel, arrow, tgtSel, provSel, translateBtn, toggleBtn, statusEl, closeBtn);
  shadow.appendChild(bar);
  document.documentElement.appendChild(_host);
}
