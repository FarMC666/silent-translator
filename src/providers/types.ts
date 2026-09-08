/**
 * Provider abstraction (docs/PLAN.md §6).
 *
 * The UI layer only ever calls `translate()`. Classic vs AI differences are
 * fully encapsulated inside each adapter. Adding a provider requires NO UI
 * changes: the settings page renders fields from `configSchema`.
 *
 * M1 ships the contracts only. Adapters + registry land in M2 (classic) / M3 (AI).
 */

import type { LangCode, SourceLang, StoredProviderConfig } from '@/shared/types';

export type { LangCode, SourceLang };

export interface TranslationRequest {
  text: string;
  from: SourceLang;
  to: LangCode;
  signal?: AbortSignal;
}

export interface TranslationResult {
  text: string;
  detectedSourceLang?: LangCode;
  providerId: string;
}

export type ProviderKind = 'classic' | 'ai';

/** Field descriptor that drives dynamic form rendering in the settings page. */
export interface ProviderFieldSchema {
  key: keyof StoredProviderConfig | string;
  label: string;
  type: 'text' | 'password' | 'url' | 'textarea' | 'select';
  required?: boolean;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  helper?: string;
}

export interface ProviderMeta {
  id: string;
  displayName: string;
  kind: ProviderKind;
  builtin: boolean;
  defaultEndpoint?: string;
  requiresApiKey: boolean;
  supportsAutoDetect: boolean;
  configSchema: ProviderFieldSchema[];
}

/** Runtime provider config (alias of the persisted shape). */
export type ProviderConfig = StoredProviderConfig;

export interface TranslationProvider {
  readonly meta: ProviderMeta;
  translate(req: TranslationRequest, cfg: ProviderConfig): Promise<TranslationResult>;
  /** Classic providers may enumerate; AI providers return 'any'. */
  listLanguages?(): LangCode[] | 'any';
}

export interface ProviderRegistry {
  register(factory: () => TranslationProvider): void;
  unregister(id: string): void;
  get(id: string): TranslationProvider | undefined;
  list(): ProviderMeta[];
}
