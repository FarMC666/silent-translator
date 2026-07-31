/**
 * Shared helpers for AI translation adapters (docs/PLAN.md §6 / §9).
 *
 * AI providers switch languages purely by rendering the System Prompt with the
 * target/source language — NO code change per language. Each adapter differs
 * only in HTTP shape (endpoint, auth header, request/response schema).
 */

import { DEFAULT_SYSTEM_PROMPT, renderSystemPrompt } from '@/core/prompts';
import type { ProviderConfig, ProviderFieldSchema, TranslationRequest } from '../types';

export interface AdapterDeps {
  fetchImpl?: typeof fetch;
}

/** Resolve the effective system prompt for a request (user override or default). */
export function systemPromptFor(req: TranslationRequest, cfg: ProviderConfig): string {
  const template = cfg.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;
  return renderSystemPrompt(template, {
    targetLang: req.to,
    sourceLang: req.from === 'auto' ? 'auto' : req.from,
  });
}

/** Config fields shared by AI providers (rendered by the settings UI, §6). */
export function aiConfigSchema(modelPlaceholder: string): ProviderFieldSchema[] {
  return [
    { key: 'apiKey', label: 'API Key', type: 'password', required: true },
    {
      key: 'model',
      label: 'Model',
      type: 'text',
      placeholder: modelPlaceholder,
      helper: 'helperDefaultModel',
    },
    {
      key: 'endpoint',
      label: 'Endpoint',
      type: 'url',
      helper: 'helperEndpoint',
    },
    {
      key: 'systemPrompt',
      label: 'System Prompt',
      type: 'textarea',
      helper: 'helperSystemPrompt',
    },
  ];
}

/** Clean up an AI translation result (models sometimes wrap in whitespace). */
export function cleanOutput(text: string): string {
  return text.trim();
}
