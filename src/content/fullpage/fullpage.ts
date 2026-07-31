/**
 * Full-page translation entry point.
 *
 * Orchestrates the toolbar, text walker, and background-SW translation pipeline.
 * State machine: idle → translating → done | error.
 */

import { showToolbar, destroyToolbar, setStatus } from './toolbar';
import { translatePage, removeTranslations, invalidateCache } from './translator';
import type { SourceLang, LangCode } from '@/shared/types';

interface StartPayload {
  sourceLang: SourceLang;
  targetLang: LangCode;
  providers: Array<{ id: string; displayName: string }>;
  currentProviderId: string;
}

let _currentProviderId = '';
let _currentTargetLang: LangCode = 'en';
let _currentSourceLang: SourceLang = 'auto';
let _aborted = false;

/**
 * Translate a single text chunk via the background service worker.
 */
async function translateChunk(text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({
      type: 'TRANSLATE_CHUNK',
      text,
      providerId: _currentProviderId,
      from: _currentSourceLang,
      to: _currentTargetLang,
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

function onTranslate(from: SourceLang, to: LangCode, providerId: string): void {
  _currentSourceLang = from;
  _currentTargetLang = to;
  _currentProviderId = providerId;
  _aborted = false;

  // Invalidate cache if provider or language changed.
  invalidateCache();

  // Remove old translations first.
  removeTranslations();

  setStatus('Translating…');
  translatePage(
    translateChunk,
    providerId,
    to,
    (done, total) => {
      if (_aborted) return;
      if (done >= total) {
        setStatus(`Done (${total} segments)`, 'done');
      } else {
        setStatus(`${done}/${total}…`);
      }
    },
  ).catch((err) => {
    if (!_aborted) {
      setStatus(`Error: ${err.message}`, 'err');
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
  _aborted = false;

  showToolbar(
    payload.sourceLang,
    payload.targetLang,
    payload.providers,
    payload.currentProviderId,
    { onTranslate, onToggleView, onClose },
  );

  // Auto-start translation.
  onTranslate(payload.sourceLang, payload.targetLang, payload.currentProviderId);
}
