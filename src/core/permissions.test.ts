import { describe, expect, it } from 'vitest';
import { originFromEndpoint } from './permissions';

describe('originFromEndpoint', () => {
  it('reduces HTTPS and local HTTP endpoints to Chrome origin patterns', () => {
    expect(originFromEndpoint('https://api.example.com/v1/chat')).toBe('https://api.example.com/*');
    expect(originFromEndpoint('http://localhost:11434/v1/chat/completions')).toBe(
      'http://localhost:11434/*',
    );
  });

  it('rejects non-network URL schemes', () => {
    expect(() => originFromEndpoint('file:///tmp/provider')).toThrow(/HTTP or HTTPS/);
    expect(() => originFromEndpoint('javascript:alert(1)')).toThrow(/HTTP or HTTPS/);
  });
});
