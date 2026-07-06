/**
 * Content script — selection detection (docs/PLAN.md §5.2).
 *
 * M1 scope: lightweight, always-on selection listener (debounced). It records
 * the current non-empty selection and anchor rect for later Toast positioning.
 * The Toast itself (Shadow DOM) and SHOW_TOAST handling land in M5.
 */

import type { RuntimeMessage } from '@/shared/types';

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

// SHOW_TOAST handling is wired in M5; ignore other messages for now.
chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
  if (message.type === 'SHOW_TOAST') {
    // M5: showToast(message.payload, lastSelection.rect)
    void lastSelection;
  }
  return false;
});
