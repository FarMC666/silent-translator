/**
 * Full-page translation entry point — v0.3.0 text-replacement edition.
 *
 * Orchestrates the toolbar, text walker, and background-SW translation pipeline.
 * Directly replaces text node content with translations; originals are saved
 * for toggle-back. State machine: idle → translating → done | error.
 */

import { showToolbar, destroyToolbar, setStatus } from './toolbar';
import {
  translatePage,
  removeTranslations,
  restoreOriginals,
  reapplyTranslations,
  invalidateCache,
} from './translator';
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
let _translating = false;
let _i18n: ToolbarI18n | undefined;

async function translateChunk(text: string, context?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({
      type: 'TRANSLATE_CHUNK',
      text,
      providerId: _currentProviderId,
      from: _currentSourceLang,
      to: _currentTargetLang,
      context,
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
  const placeholders = ['__COUNT__', '$LANG$', '$NAME$'];
  for (let i = 0; i < args.length && i < placeholders.length; i++) {
    result = result.replace(placeholders[i], args[i]);
  }
  return result;
}

function onTranslate(from: SourceLang, to: LangCode, providerId: string): void {
  if (_translating) return; // prevent concurrent runs
  _translating = true;

  _currentSourceLang = from;
  _currentTargetLang = to;
  _currentProviderId = providerId;
  _aborted = false;

  invalidateCache();
  removeTranslations();

  setStatus(statusText('translating'));
  translatePage(
    translateChunk,
    providerId,
    to,
    (done, total) => {
      if (_aborted) return;
      if (done >= total) {
        setStatus(statusText('done', String(total)), 'done');
        _translating = false;
      } else {
        setStatus(`${done}/${total}…`);
      }
    },
  ).catch(() => {
    if (!_aborted) {
      setStatus(statusText('error'), 'err');
      _translating = false;
    }
  });
}

function onToggleView(showOriginal: boolean): void {
  if (showOriginal) {
    restoreOriginals();
  } else {
    reapplyTranslations(_currentProviderId, _currentTargetLang);
  }
}

function onClose(): void {
  _aborted = true;
  _translating = false;
  removeTranslations();
  invalidateCache();
  destroyToolbar();
}

export async function startFullPageTranslation(payload: StartPayload): Promise<void> {
  // Prevent double-start from repeated messages.
  if (_translating) return;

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
