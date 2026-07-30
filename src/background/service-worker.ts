/**
 * Background Service Worker (docs/PLAN.md §5.1).
 *
 * MV3 event-driven worker — stateless; all state lives in chrome.storage.local.
 * Registers the right-click menu and routes a selection translation through the
 * default provider, streaming loading → result/error toasts to the tab (§5.2).
 */

import type { RuntimeMessage, ToastData, ToastContext, StorageState } from '@/shared/types';
import { loadState } from '@/core/storage';
import { resolveTargetLang } from '@/core/language';
import { translate, TranslateError } from '@/core/translate';
import { getRegistry, syncCustomProviders } from '@/providers';

const CONTEXT_MENU_ID = 'silent-translator-translate-selection';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: '用 Silent Translator 翻译此段',
    contexts: ['selection'],
  });
});

// Clicking the toolbar icon opens the side panel (falls back gracefully).
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {
  /* older Chromium without setPanelBehavior */
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  const text = info.selectionText?.trim();
  if (!text || tab?.id == null) return;
  void routeTranslateSelection(text, tab.id);
});

function sendToast(tabId: number, toast: ToastData, context?: ToastContext): void {
  chrome.tabs.sendMessage(tabId, { type: 'SHOW_TOAST', toast, context } satisfies RuntimeMessage).catch(
    () => {
      /* tab may have no content script (e.g. chrome:// pages) — ignore */
    },
  );
}

function buildToastContext(text: string, state: StorageState): ToastContext {
  return {
    originalText: text,
    sourceLang: state.settings.sourceLang,
    targetLang: resolveTargetLang(state.settings, navigator.language || 'en'),
    providers: getRegistry().list().map((p) => ({ id: p.id, displayName: p.displayName })),
    currentProviderId: state.settings.defaultProviderId ?? '',
  };
}

async function routeTranslateSelection(text: string, tabId: number): Promise<void> {
  await syncCustomProviders();
  const state = await loadState();
  const providerId = state.settings.defaultProviderId;
  const ctx = buildToastContext(text, state);

  if (!providerId) {
    sendToast(tabId, { state: 'error', message: '请先在侧边栏选择并配置翻译服务商。' }, ctx);
    return;
  }

  const providerName = getRegistry().get(providerId)?.meta.displayName ?? providerId;
  sendToast(tabId, { state: 'loading' }, ctx);

  try {
    const to = resolveTargetLang(state.settings, navigator.language || 'en');
    const result = await translate({
      text,
      providerId,
      to,
      from: state.settings.sourceLang,
    });
    sendToast(tabId, {
      state: 'result',
      text: result.text,
      detectedSourceLang: result.detectedSourceLang,
      providerName,
    }, ctx);
  } catch (e) {
    const message =
      e instanceof TranslateError || e instanceof Error ? e.message : '翻译失败，请重试。';
    sendToast(tabId, { state: 'error', message }, ctx);
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message.type === 'PING') {
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'RECONFIGURE_AND_TRANSLATE') {
    const tabId = _sender.tab?.id;
    if (tabId == null) return false;
    void routeReconfigureTranslate(message, tabId);
    return false;
  }
  return false;
});

async function routeReconfigureTranslate(
  msg: Extract<RuntimeMessage, { type: 'RECONFIGURE_AND_TRANSLATE' }>,
  tabId: number,
): Promise<void> {
  await syncCustomProviders();
  const state = await loadState();
  const providerName = getRegistry().get(msg.providerId)?.meta.displayName ?? msg.providerId;

  // Build context reflecting the user's new choices for the re-translated toast.
  const ctx = buildToastContext(msg.text, {
    ...state,
    settings: { ...state.settings, sourceLang: msg.from, defaultProviderId: msg.providerId },
  });
  // Override targetLang since the user explicitly chose it in the toast.
  ctx.targetLang = msg.to;
  ctx.currentProviderId = msg.providerId;
  ctx.sourceLang = msg.from;

  sendToast(tabId, { state: 'loading' }, ctx);

  try {
    const result = await translate({
      text: msg.text,
      providerId: msg.providerId,
      to: msg.to,
      from: msg.from,
    });
    sendToast(tabId, {
      state: 'result',
      text: result.text,
      detectedSourceLang: result.detectedSourceLang,
      providerName,
    }, ctx);
  } catch (e) {
    const message =
      e instanceof TranslateError || e instanceof Error ? e.message : '翻译失败，请重试。';
    sendToast(tabId, { state: 'error', message }, ctx);
  }
}
