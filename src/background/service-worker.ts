/**
 * Background Service Worker (docs/PLAN.md §5.1).
 *
 * MV3 event-driven worker — stateless; all state lives in chrome.storage.local.
 * M1 scope: register the context menu and route messages. Actual translation
 * dispatch lands in M2 (classic) / M3 (AI).
 */

import type { RuntimeMessage } from '@/shared/types';

const CONTEXT_MENU_ID = 'silent-translator-translate-selection';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: '用 Silent Translator 翻译此段',
    contexts: ['selection'],
  });
});

// Clicking the toolbar icon opens the side panel (falls back gracefully if the
// API is unavailable on the current Chromium build).
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {
  /* older Chromium without setPanelBehavior — action click handled elsewhere */
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  const text = info.selectionText?.trim();
  if (!text || !tab?.id) return;
  // M2/M3: translate via default provider, then send SHOW_TOAST to the tab.
  void routeTranslateSelection(text, tab.id);
});

async function routeTranslateSelection(_text: string, _tabId: number): Promise<void> {
  // Implemented in M2 (classic) / M3 (AI).
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  switch (message.type) {
    case 'PING':
      sendResponse({ ok: true });
      break;
    // TRANSLATE_SELECTION / others handled from M2 onward.
    default:
      break;
  }
  return false;
});
