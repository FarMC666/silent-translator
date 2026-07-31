/**
 * Full-page translation entry point.
 *
 * Orchestrates the toolbar, text walker, and background-SW translation pipeline.
 * State machine: idle → translating → done | error.
 */

import { showToolbar, destroyToolbar, setStatus } from './toolbar';
import { translatePage, removeTranslations, invalidateCache } from './translator';
import type { SourceLang, LangCode, ToolbarI18n } from '@/shared/types';

interface StartPayload {
  sourceLang: SourceLang;
  targetLang: LangCode;
  providers: Array<{ id: string; displayName: string }>;
  currentProviderId: string;
  toolbarI18n: ToolbarI18n;
}

let _currentProviderId = '';
let _currentTargetLang: LangCode = 'en';
let _currentSourceLang: SourceLang = 'auto';
let _aborted = false;
let _i18n: ToolbarI18n | undefined;
let _contextText = ''; // surrounding paragraph for AI context

/**
 * Translate a single text chunk via the background service worker.
 */
async function translateChunk(text: string, context?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({
      type: 'TRANSLATE_CHUNK',
      text,
      providerId: _currentProviderId,
      from: _currentSourceLang,
      to: _currentTargetLang,
      context: context || _contextText,
    }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response?.error) {
        reject(new Error(response.error));
        return;
      }
      resolve(response?.text ?? '');
    });
  });
}

function statusText(key: keyof ToolbarI18n, ...args: string[]): string {
  const tmpl = _i18n?.[key] ?? key;
  let result = tmpl;
  // Replace named placeholders: $COUNT$, $LANG$, etc.
  const placeholders = ['$COUNT$', '$LANG$', '$NAME$'];
  for (let i = 0; i < args.length && i < placeholders.length; i++) {
    result = result.replace(placeholders[i], args[i]);
  }
  return result;
}

function onTranslate(from: SourceLang, to: LangCode, providerId: string): void {
  _currentSourceLang = from;
  _currentTargetLang = to;
  _currentProviderId = providerId;
  _aborted = false;

  // Invalidate cache if provider or language changed.
  invalidateCache();

  // Remove old translations first.
  removeTranslations();

  setStatus(statusText('translating'));
  translatePage(
    (text, context) => translateChunk(text, context),
    providerId,
    to,
    (done, total) => {
      if (_aborted) return;
      if (done >= total) {
        setStatus(statusText('done', String(total)), 'done');
      } else {
        setStatus(`${done}/${total}…`);
      }
    },
  ).catch((err) => {
    if (!_aborted) {
      setStatus(statusText('error') + `: ${err.message}`, 'err');
    }
  });
}

function onToggleView(showOriginal: boolean): void {
  const transEls = document.querySelectorAll('.st-fullpage-trans') as NodeListOf<HTMLElement>;
  transEls.forEach((el) => {
    el.style.display = showOriginal ? 'none' : 'block';
  });
}

function onClose(): void {
  _aborted = true;
  removeTranslations();
  invalidateCache();
  destroyToolbar();
}

export async function startFullPageTranslation(payload: StartPayload): Promise<void> {
  _currentSourceLang = payload.sourceLang;
  _currentTargetLang = payload.targetLang;
  _currentProviderId = payload.currentProviderId;
  _i18n = payload.toolbarI18n;
  _aborted = false;

  showToolbar(
    payload.sourceLang,
    payload.targetLang,
    payload.providers,
    payload.currentProviderId,
    payload.toolbarI18n,
    { onTranslate, onToggleView, onClose },
  );

  // Auto-start translation.
  onTranslate(payload.sourceLang, payload.targetLang, payload.currentProviderId);
}
