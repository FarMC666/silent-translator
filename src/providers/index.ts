/**
 * Built-in provider bootstrap (docs/PLAN.md §6).
 *
 * A shared registry preloaded with the built-in classic providers (M2).
 * AI providers register here in M3. Nothing else in the app constructs
 * providers directly — they go through this registry.
 */

import { createRegistry } from './registry';
import { createDeepLProvider } from './classic/deepl';
import { createGoogleProvider } from './classic/google';
import { createClaudeProvider } from './ai/claude';
import { createGeminiProvider } from './ai/gemini';
import { createOpenAICompatibleProvider } from './ai/openai-compatible';
import { loadState } from '@/core/storage';
import type { ProviderRegistry } from './types';

/** OpenAI-compatible providers share one adapter; only their endpoint/model differ. */
const OPENAI_COMPAT = [
  {
    id: 'openai',
    displayName: 'ChatGPT',
    defaultEndpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
  },
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    defaultEndpoint: 'https://api.deepseek.com/v1/chat/completions',
    defaultModel: 'deepseek-v4-flash',
  },
  {
    id: 'doubao',
    displayName: 'Doubao',
    defaultEndpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
    defaultModel: 'doubao-seed-2.0-lite',
  },
] as const;

let singleton: ProviderRegistry | undefined;

export function getRegistry(): ProviderRegistry {
  if (!singleton) {
    singleton = createRegistry();
    // Classic (M2)
    singleton.register(() => createDeepLProvider());
    singleton.register(() => createGoogleProvider());
    // AI (M3)
    singleton.register(() => createClaudeProvider());
    singleton.register(() => createGeminiProvider());
    for (const spec of OPENAI_COMPAT) {
      singleton.register(() => createOpenAICompatibleProvider(spec));
    }
  }
  return singleton;
}

export { createRegistry } from './registry';

/** Register a user-added custom provider (OpenAI-compatible) at runtime (§6). */
export function registerCustomProvider(spec: {
  id: string;
  displayName: string;
  endpoint: string;
  defaultModel: string;
}): void {
  getRegistry().register(() =>
    createOpenAICompatibleProvider({
      id: spec.id,
      displayName: spec.displayName,
      defaultEndpoint: spec.endpoint,
      defaultModel: spec.defaultModel,
      builtin: false,
    }),
  );
}

/**
 * Ensure custom providers from storage are registered in this context's
 * registry. Idempotent — safe to call on every side panel / options / worker
 * startup so custom providers appear everywhere with no UI change.
 */
export async function syncCustomProviders(): Promise<void> {
  const state = await loadState();
  const reg = getRegistry();
  const storedIds = new Set(state.customProviders.map((spec) => spec.id));
  for (const meta of reg.list()) {
    if (!meta.builtin && !storedIds.has(meta.id)) reg.unregister(meta.id);
  }
  for (const spec of state.customProviders) {
    // Re-register so edits to display name/default endpoint/model take effect.
    registerCustomProvider(spec);
  }
}
