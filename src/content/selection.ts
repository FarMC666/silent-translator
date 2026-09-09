/**
 * Content script — selection detection + toast host + full-page translation router
 * and routes translation results back into the active page.
 *
 * Lightweight, always-on selection listener (debounced) records the current
 * non-empty selection and anchor rect. Routes SHOW_TOAST and full-page
 * translation messages from the background worker.
 */

import type { RuntimeMessage } from '@/shared/types';
import { showToast, destroyToast } from './toast/toast';

const DEBOUNCE_MS = 250;

let debounceTimer: number | undefined;

interface CapturedSelection {
  text: string;
  rect: DOMRect | null;
}

let lastSelection: CapturedSelection = { text: '', rect: null };

function captureSelection(): void {
  const sel = window.getSelection();
  const text = sel?.toString().trim() ?? '';
  if (!text) {
    lastSelection = { text: '', rect: null };
    return;
  }
  const rect = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).getBoundingClientRect() : null;
  lastSelection = { text, rect };
}

document.addEventListener('selectionchange', () => {
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(captureSelection, DEBOUNCE_MS);
});

// ---- Message routing ----

chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
  if (message.type === 'SHOW_TOAST') {
    showToast(message.toast, lastSelection.rect, message.context);
  }
  if (message.type === 'FULL_PAGE_TRANSLATION_READY') {
    void startFullPage(message);
  }
  return false;
});

// Clean up if the page is navigating away.
window.addEventListener('pagehide', () => destroyToast(), { once: true });

// ---- Full-page translation bootstrap (dynamic import) ----

async function startFullPage(
  message: Extract<RuntimeMessage, { type: 'FULL_PAGE_TRANSLATION_READY' }>,
): Promise<void> {
  const { startFullPageTranslation } = await import('./fullpage/fullpage');
  await startFullPageTranslation({
    sourceLang: message.sourceLang,
    targetLang: message.targetLang,
    providers: message.providers,
    currentProviderId: message.currentProviderId,
    toolbarI18n: message.toolbarI18n,
  });
}
