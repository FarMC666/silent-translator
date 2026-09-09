/**
 * Shared types — Storage Schema (docs/PLAN.md §7) and message protocol.
 * Provider-facing contracts live in src/providers/types.ts (§6).
 */

export type LangCode = string; // BCP-47, e.g. 'en', 'zh-CN'
export type SourceLang = LangCode | 'auto';
export type ThemePref = 'system' | 'light' | 'dark';

/** Persisted provider configuration (§7). apiKey is stored locally and sent only for provider auth. */
export interface StoredProviderConfig {
  id: string;
  apiKey?: string;
  endpoint?: string;
  model?: string;
  systemPrompt?: string;
  extra?: Record<string, unknown>;
}

export interface AppSettings {
  targetLang: LangCode | null; // null = never manually set (§8)
  sourceLang: SourceLang;
  targetLangUserSet: boolean;
  defaultProviderId: string | null;
  theme: ThemePref;
}

/** A user-added custom provider (OpenAI-compatible). Registered at runtime (§6). */
export interface CustomProviderSpec {
  id: string; // e.g. 'custom-1699…'
  displayName: string;
  endpoint: string;
  defaultModel: string;
}

/** Root shape of chrome.storage.local (§7). */
export interface StorageState {
  schemaVersion: number;
  settings: AppSettings;
  providers: StoredProviderConfig[];
  customProviders: CustomProviderSpec[];
  grantedHosts: string[];
}

export const CURRENT_SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS: AppSettings = {
  targetLang: null,
  sourceLang: 'auto',
  targetLangUserSet: false,
  defaultProviderId: null,
  theme: 'system',
};

export const DEFAULT_STATE: StorageState = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  settings: DEFAULT_SETTINGS,
  providers: [],
  customProviders: [],
  grantedHosts: [],
};

/* ---- Message protocol (background <-> sidepanel/content), §5 ---- */

/** Toast payload sent from the background worker to a tab's content script (§5.2). */
export interface ToastData {
  state: 'loading' | 'result' | 'error';
  text?: string; // translated text (result)
  detectedSourceLang?: LangCode;
  providerName?: string;
  message?: string; // error message (error)
}

/** A provider entry in the toast's selector snapshot. */
export interface ProviderOption {
  id: string;
  displayName: string;
}

/** Pre-resolved i18n strings passed to the content-script toast. */
export interface ToastI18n {
  sourceLang: string;
  targetLang: string;
  provider: string;
  close: string;
  translateFailed: string;
  detectedLang: string; // template with $LANG$ placeholder
  autoDetect: string;
}

/**
 * Context assembled by the background worker so the toast can render language
 * and provider selectors and issue re-translate requests without importing
 * storage or provider modules.
 */
export interface ToastContext {
  originalText: string;
  sourceLang: SourceLang;
  targetLang: LangCode;
  providers: ProviderOption[];
  currentProviderId: string;
  i18n: ToastI18n;
}

/** i18n strings for the full-page translation toolbar (content-script context). */
export interface ToolbarI18n {
  sourceLang: string;
  targetLang: string;
  provider: string;
  translateBtn: string;
  showOriginal: string;
  showTranslation: string;
  translating: string;
  done: string;
  error: string;
  autoDetect: string;
  close: string;
}

export type RuntimeMessage =
  | { type: 'TRANSLATE_SELECTION'; text: string }
  | { type: 'SHOW_TOAST'; toast: ToastData; context?: ToastContext }
  | { type: 'RECONFIGURE_AND_TRANSLATE'; text: string; providerId: string; from: SourceLang; to: LangCode }
  | { type: 'START_FULL_PAGE_TRANSLATION' }
  | { type: 'FULL_PAGE_TRANSLATION_READY'; sourceLang: SourceLang; targetLang: LangCode; providers: ProviderOption[]; currentProviderId: string; toolbarI18n: ToolbarI18n }
  | { type: 'TRANSLATE_CHUNK'; requestId: string; text: string; providerId: string; from: SourceLang; to: LangCode }
  | { type: 'CANCEL_FULL_PAGE_TRANSLATION'; requestId: string }
  | { type: 'TEST_TRANSLATE'; providerId: string; text: string; from: SourceLang; to: LangCode }
  | { type: 'PING' };
