/**
 * Shared types — Storage Schema (docs/PLAN.md §7) and message protocol.
 * Provider-facing contracts live in src/providers/types.ts (§6).
 */

export type LangCode = string; // BCP-47, e.g. 'en', 'zh-CN'
export type SourceLang = LangCode | 'auto';
export type ThemePref = 'system' | 'light' | 'dark';

/** Persisted provider configuration (§7). apiKey never leaves the device (§11). */
export interface StoredProviderConfig {
  id: string;
  apiKey?: string;
  endpoint?: string;
  model?: string;
  systemPrompt?: string;
  extra?: Record<string, unknown>;
}

export interface ToastSettings {
  autoDismissMs: number; // default 4000 (§8, 3–5s window)
}

export interface AppSettings {
  targetLang: LangCode | null; // null = never manually set (§8)
  sourceLang: SourceLang;
  targetLangUserSet: boolean;
  defaultProviderId: string | null;
  theme: ThemePref;
  toast: ToastSettings;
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
  toast: { autoDismissMs: 4000 },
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
  dismissMs?: number; // auto-dismiss (result), from settings.toast.autoDismissMs
}

export type RuntimeMessage =
  | { type: 'TRANSLATE_SELECTION'; text: string }
  | { type: 'SHOW_TOAST'; toast: ToastData }
  | { type: 'PING' };
