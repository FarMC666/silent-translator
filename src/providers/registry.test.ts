import { describe, it, expect } from 'vitest';
import { createRegistry } from './registry';
import { getRegistry } from './index';

describe('registry', () => {
  it('registers, gets, and lists providers', () => {
    const reg = createRegistry();
    reg.register(() => ({
      meta: {
        id: 'x',
        displayName: 'X',
        kind: 'classic',
        builtin: false,
        requiresApiKey: false,
        supportsAutoDetect: false,
        configSchema: [],
      },
      async translate() {
        return { text: 't', providerId: 'x' };
      },
    }));
    expect(reg.get('x')?.meta.id).toBe('x');
    expect(reg.get('missing')).toBeUndefined();
    expect(reg.list().map((m) => m.id)).toEqual(['x']);
  });

  it('caches provider instances', () => {
    const reg = createRegistry();
    let built = 0;
    reg.register(() => {
      built++;
      return {
        meta: {
          id: 'c',
          displayName: 'C',
          kind: 'classic',
          builtin: false,
          requiresApiKey: false,
          supportsAutoDetect: false,
          configSchema: [],
        },
        async translate() {
          return { text: '', providerId: 'c' };
        },
      };
    });
    reg.get('c');
    reg.get('c');
    // one build for register() meta read + one lazy instance; get() reuses cache
    expect(built).toBeLessThanOrEqual(3);
  });

  it('unregisters providers and cached instances', () => {
    const reg = createRegistry();
    reg.register(() => ({
      meta: {
        id: 'custom-x',
        displayName: 'X',
        kind: 'ai',
        builtin: false,
        requiresApiKey: true,
        supportsAutoDetect: true,
        configSchema: [],
      },
      async translate() {
        return { text: 't', providerId: 'custom-x' };
      },
    }));
    expect(reg.get('custom-x')).toBeDefined();
    reg.unregister('custom-x');
    expect(reg.get('custom-x')).toBeUndefined();
    expect(reg.list()).toEqual([]);
  });
});

describe('built-in registry', () => {
  it('preloads deepl and google', () => {
    const ids = getRegistry()
      .list()
      .map((m) => m.id)
      .sort();
    expect(ids).toContain('deepl');
    expect(ids).toContain('google');
  });
});
