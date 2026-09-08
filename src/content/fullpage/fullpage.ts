/**
 * Full-page translation entry point.
 *
 * Every run has a local AbortController and a request id shared with the
 * background worker. Cancelling restores the page, stops queued DOM writes,
 * and aborts provider fetches already in flight.
 */

import { showToolbar, destroyToolbar, setStatus } from './toolbar';
import {
  translatePage,
  removeTranslations,
  restoreOriginals,
  reapplyTranslations,
  invalidateCache,
} from './translator';
import type { SourceLang, LangCode, ToolbarI18n, RuntimeMessage } from '@/shared/types';

interface StartPayload {
  sourceLang: SourceLang;
  targetLang: LangCode;
  providers: Array<{ id: string; displayName: string }>;
  currentProviderId: string;
  toolbarI18n: ToolbarI18n;
}

interface TranslationRun {
  id: string;
  controller: AbortController;
}

let _currentProviderId = '';
let _currentTargetLang: LangCode = 'en';
let _currentRun: TranslationRun | undefined;
let _i18n: ToolbarI18n | undefined;
let _showingOriginal = false;

function newRequestId(): string {
  return crypto.randomUUID();
}

async function translateChunk(
  text: string,
  requestId: string,
  providerId: string,
  from: SourceLang,
  to: LangCode,
  signal: AbortSignal,
): Promise<string> {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException('Translation cancelled', 'AbortError');
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException('Translation cancelled', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });

    chrome.runtime.sendMessage({
      type: 'TRANSLATE_CHUNK',
      requestId,
      text,
      providerId,
      from,
      to,
    } satisfies RuntimeMessage, (response) => {
      signal.removeEventListener('abort', onAbort);
      if (signal.aborted) {
        reject(signal.reason ?? new DOMException('Translation cancelled', 'AbortError'));
        return;
      }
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

function cancelCurrentRun(): void {
  const run = _currentRun;
  if (!run) return;
  _currentRun = undefined;
  run.controller.abort(new DOMException('Translation cancelled', 'AbortError'));
  chrome.runtime.sendMessage({
    type: 'CANCEL_FULL_PAGE_TRANSLATION',
    requestId: run.id,
  } satisfies RuntimeMessage).catch(() => {
    /* the worker may already have completed all requests */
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
  cancelCurrentRun();

  _currentTargetLang = to;
  _currentProviderId = providerId;

  const run: TranslationRun = { id: newRequestId(), controller: new AbortController() };
  _currentRun = run;

  invalidateCache();
  removeTranslations();
  setStatus(statusText('translating'));

  void translatePage(
    (text) => translateChunk(text, run.id, providerId, from, to, run.controller.signal),
    providerId,
    to,
    (done, total, failed) => {
      if (_currentRun?.id !== run.id || run.controller.signal.aborted) return;
      if (_showingOriginal) restoreOriginals();
      if (done < total) setStatus(failed > 0 ? `${done}/${total} · ${failed}×` : `${done}/${total}…`);
    },
    { sourceLang: from, signal: run.controller.signal },
  ).then((stats) => {
    if (_currentRun?.id !== run.id || run.controller.signal.aborted) return;
    if (stats.failed > 0) {
      setStatus(`${statusText('error')} (${stats.failed}/${stats.total})`, 'err');
    } else {
      setStatus(statusText('done', String(stats.total)), 'done');
    }
  }).catch((error: unknown) => {
    if (_currentRun?.id === run.id && !run.controller.signal.aborted) {
      setStatus(error instanceof Error ? error.message : statusText('error'), 'err');
    }
  }).finally(() => {
    if (_currentRun?.id === run.id) _currentRun = undefined;
  });
}

function onToggleView(showOriginal: boolean): void {
  _showingOriginal = showOriginal;
  if (showOriginal) {
    restoreOriginals();
  } else {
    reapplyTranslations(_currentProviderId, _currentTargetLang);
  }
}

function onClose(): void {
  cancelCurrentRun();
  removeTranslations();
  invalidateCache();
  destroyToolbar();
}

export async function startFullPageTranslation(payload: StartPayload): Promise<void> {
  cancelCurrentRun();

  _currentTargetLang = payload.targetLang;
  _currentProviderId = payload.currentProviderId;
  _i18n = payload.toolbarI18n;
  _showingOriginal = false;

  showToolbar(
    payload.sourceLang,
    payload.targetLang,
    payload.providers,
    payload.currentProviderId,
    payload.toolbarI18n,
    { onTranslate, onToggleView, onClose },
  );

  onTranslate(payload.sourceLang, payload.targetLang, payload.currentProviderId);
}
