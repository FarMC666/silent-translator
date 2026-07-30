/**
 * Content script — selection detection + toast host (docs/PLAN.md §5.2).
 *
 * Lightweight, always-on selection listener (debounced) records the current
 * non-empty selection and anchor rect. When the background worker sends
 * SHOW_TOAST (after a right-click translate), we render the Shadow-DOM toast
 * near the last selection.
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

chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
  if (message.type === 'SHOW_TOAST') {
    showToast(message.toast, lastSelection.rect, message.context);
  }
  return false;
});

// Clean up if the page is navigating away.
window.addEventListener('pagehide', () => destroyToast(), { once: true });
