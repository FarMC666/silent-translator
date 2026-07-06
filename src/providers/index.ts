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
    defaultModel: 'deepseek-chat',
  },
  {
    id: 'doubao',
    displayName: '豆包',
    defaultEndpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
    defaultModel: 'doubao-seed-1-6',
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
