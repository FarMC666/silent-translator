/**
 * Provider registry (docs/PLAN.md §6).
 *
 * Holds provider factories keyed by id. The UI layer resolves a provider by id
 * and calls translate() — it never needs to know classic vs AI. Adding a
 * provider = registering one factory; no UI changes required.
 */

import type { ProviderMeta, ProviderRegistry, TranslationProvider } from './types';

export function createRegistry(): ProviderRegistry {
  const factories = new Map<string, () => TranslationProvider>();
  const instances = new Map<string, TranslationProvider>();

  return {
    register(factory) {
      const meta = factory().meta;
      factories.set(meta.id, factory);
      instances.delete(meta.id); // reset any cached instance
    },
    unregister(id) {
      factories.delete(id);
      instances.delete(id);
    },
    get(id) {
      if (!factories.has(id)) return undefined;
      let inst = instances.get(id);
      if (!inst) {
        inst = factories.get(id)!();
        instances.set(id, inst);
      }
      return inst;
    },
    list(): ProviderMeta[] {
      return [...factories.values()].map((f) => f().meta);
    },
  };
}
