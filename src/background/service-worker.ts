/**
 * Background service worker for menus and translation routing.
 *
 * MV3 event-driven worker — stateless; all state lives in chrome.storage.local.
 * Registers the right-click menu and routes translation requests (selection
 * translate + full-page translate) through the default provider.
 *
 * Refactored v0.3.0: shared translation-routing helpers extracted; permission
 * request moved earlier in the call chain for selection translation.
 */

import type { RuntimeMessage, ToastData, ToastContext, ToastI18n, ToolbarI18n, StorageState } from '@/shared/types';
import { loadState } from '@/core/storage';
import { resolveTargetLang } from '@/core/language';
import { translate, TranslateError } from '@/core/translate';
import { getRegistry, syncCustomProviders } from '@/providers';

const CONTEXT_MENU_ID_SELECTION = 'silent-translator-translate-selection';
const CONTEXT_MENU_ID_PAGE = 'silent-translator-translate-page';
const fullPageControllers = new Map<string, Set<AbortController>>();

function trackFullPageRequest(requestId: string, controller: AbortController): void {
  const controllers = fullPageControllers.get(requestId) ?? new Set<AbortController>();
  controllers.add(controller);
  fullPageControllers.set(requestId, controllers);
}

function untrackFullPageRequest(requestId: string, controller: AbortController): void {
  const controllers = fullPageControllers.get(requestId);
  if (!controllers) return;
  controllers.delete(controller);
  if (controllers.size === 0) fullPageControllers.delete(requestId);
}

function cancelFullPageRequests(requestId: string): void {
  const controllers = fullPageControllers.get(requestId);
  if (!controllers) return;
  fullPageControllers.delete(requestId);
  for (const controller of controllers) controller.abort();
}

function t(name: string, substitutions?: string | string[]): string {
  return chrome.i18n.getMessage(name, substitutions) || name;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID_SELECTION,
    title: t('translateSelection'),
    contexts: ['selection'],
  });
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID_PAGE,
    title: t('translatePage'),
    contexts: ['page'],
  });
});

// Clicking the toolbar icon opens the side panel (falls back gracefully).
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {
  /* older Chromium without setPanelBehavior */
});

// ---- Event handlers ----

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === CONTEXT_MENU_ID_SELECTION) {
    const text = info.selectionText?.trim();
    if (!text) return;
    void routeTranslateSelection(text, tab.id);
  }

  if (info.menuItemId === CONTEXT_MENU_ID_PAGE) {
    void routeTranslateFullPage(tab.id);
  }
});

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
  if (message.type === 'CANCEL_FULL_PAGE_TRANSLATION') {
    cancelFullPageRequests(message.requestId);
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'TRANSLATE_CHUNK') {
    const controller = new AbortController();
    trackFullPageRequest(message.requestId, controller);
    void (async () => {
      try {
        await syncCustomProviders();
        const state = await loadState();
        const to = message.to ?? resolveTargetLang(state.settings, navigator.language || 'en');
        const from = message.from ?? state.settings.sourceLang;

        const result = await translate({
          text: message.text,
          providerId: message.providerId,
          to,
          from,
          signal: controller.signal,
        });
        sendResponse({ text: result.text });
      } catch (e) {
        const msg = e instanceof TranslateError || e instanceof Error ? e.message : t('errorTranslateFailed');
        sendResponse({ error: msg });
      } finally {
        untrackFullPageRequest(message.requestId, controller);
      }
    })();
    return true;
  }
  if (message.type === 'TEST_TRANSLATE') {
    void (async () => {
      try {
        await syncCustomProviders();
        const result = await translate({
          text: message.text,
          providerId: message.providerId,
          to: message.to,
          from: message.from,
          requestPermission: true,
        });
        sendResponse({ text: result.text });
      } catch (e) {
        const msg = e instanceof TranslateError || e instanceof Error ? e.message : t('errorTranslateFailed');
        sendResponse({ error: msg });
      }
    })();
    return true;
  }
  return false;
});

// ---- Utility: Toast communication ----

function sendToast(tabId: number, toast: ToastData, context?: ToastContext): void {
  chrome.tabs.sendMessage(tabId, { type: 'SHOW_TOAST', toast, context } satisfies RuntimeMessage).catch(
    () => {
      /* tab may have no content script (e.g. chrome:// pages) — ignore */
    },
  );
}

// ---- Context builders ----

function buildToastI18n(): ToastI18n {
  return {
    sourceLang: t('toastSourceLang'),
    targetLang: t('toastTargetLang'),
    provider: t('toastProvider'),
    close: t('toastClose'),
    translateFailed: t('toastTranslateFailed'),
    detectedLang: t('toastDetectedLang'),
    autoDetect: t('autoDetect'),
  };
}

function buildToastContext(text: string, state: StorageState): ToastContext {
  return {
    originalText: text,
    sourceLang: state.settings.sourceLang,
    targetLang: resolveTargetLang(state.settings, navigator.language || 'en'),
    providers: getRegistry().list().map((p) => ({ id: p.id, displayName: p.displayName })),
    currentProviderId: state.settings.defaultProviderId ?? '',
    i18n: buildToastI18n(),
  };
}

// ---- Shared translation helpers ----

interface TranslateCallParams {
  text: string;
  providerId: string;
  to: string;
  from: string;
}

/**
 * Execute a translation and report the result to the given tab via toast.
 * Shared by selection-translate and toast re-translate paths.
 */
async function doTranslateAndToast(
  tabId: number,
  params: TranslateCallParams,
  ctx: ToastContext,
): Promise<void> {
  sendToast(tabId, { state: 'loading' }, ctx);

  try {
    const result = await translate({
      text: params.text,
      providerId: params.providerId,
      to: params.to,
      from: params.from,
    });
    const providerName = getRegistry().get(params.providerId)?.meta.displayName ?? params.providerId;
    sendToast(tabId, {
      state: 'result',
      text: result.text,
      detectedSourceLang: result.detectedSourceLang,
      providerName,
    }, ctx);
  } catch (e) {
    const message =
      e instanceof TranslateError || e instanceof Error ? e.message : t('errorTranslateFailed');
    sendToast(tabId, { state: 'error', message }, ctx);
  }
}

// ---- Routing: selection translate (right-click menu) ----

async function routeTranslateSelection(text: string, tabId: number): Promise<void> {
  await syncCustomProviders();
  const state = await loadState();
  const providerId = state.settings.defaultProviderId;

  if (!providerId) {
    const ctx = buildToastContext(text, state);
    sendToast(tabId, { state: 'error', message: t('errorNoProvider') }, ctx);
    return;
  }

  const to = resolveTargetLang(state.settings, navigator.language || 'en');
  const ctx = buildToastContext(text, state);
  await doTranslateAndToast(tabId, { text, providerId, to, from: state.settings.sourceLang }, ctx);
}

// ---- Routing: toast re-translate (language/provider change in toast) ----

async function routeReconfigureTranslate(
  msg: Extract<RuntimeMessage, { type: 'RECONFIGURE_AND_TRANSLATE' }>,
  tabId: number,
): Promise<void> {
  await syncCustomProviders();
  const state = await loadState();

  const ctx = buildToastContext(msg.text, {
    ...state,
    settings: { ...state.settings, sourceLang: msg.from, defaultProviderId: msg.providerId },
  });
  ctx.targetLang = msg.to;
  ctx.currentProviderId = msg.providerId;
  ctx.sourceLang = msg.from;

  await doTranslateAndToast(tabId, { text: msg.text, providerId: msg.providerId, to: msg.to, from: msg.from }, ctx);
}

// ---- Toolbar i18n builder ----

function buildToolbarI18n(): ToolbarI18n {
  return {
    sourceLang: t('sourceLang'),
    targetLang: t('targetLang'),
    provider: t('provider'),
    translateBtn: t('toolbarTranslate'),
    showOriginal: t('toolbarShowOriginal'),
    showTranslation: t('toolbarShowTranslation'),
    translating: t('toolbarTranslating'),
    done: t('toolbarDone'),
    error: t('toolbarError'),
    autoDetect: t('autoDetect'),
    close: t('toolbarClose'),
  };
}

// ---- Routing: full-page translate (right-click menu) ----

async function routeTranslateFullPage(tabId: number): Promise<void> {
  await syncCustomProviders();
  const state = await loadState();
  const targetLang = resolveTargetLang(state.settings, navigator.language || 'en');

  chrome.tabs.sendMessage(tabId, {
    type: 'FULL_PAGE_TRANSLATION_READY',
    sourceLang: state.settings.sourceLang,
    targetLang,
    providers: getRegistry().list().map((p) => ({ id: p.id, displayName: p.displayName })),
    currentProviderId: state.settings.defaultProviderId ?? '',
    toolbarI18n: buildToolbarI18n(),
  } satisfies RuntimeMessage).catch(() => {
    /* tab may not have content script */
  });
}
