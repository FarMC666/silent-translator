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
import type { ProviderRegistry } from './types';

let singleton: ProviderRegistry | undefined;

export function getRegistry(): ProviderRegistry {
  if (!singleton) {
    singleton = createRegistry();
    singleton.register(() => createDeepLProvider());
    singleton.register(() => createGoogleProvider());
  }
  return singleton;
}

export { createRegistry } from './registry';
