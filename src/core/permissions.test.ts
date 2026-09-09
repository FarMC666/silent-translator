import { describe, expect, it } from 'vitest';
import { originFromEndpoint } from './permissions';

describe('originFromEndpoint', () => {
  it('reduces HTTPS and local HTTP endpoints to Chrome origin patterns', () => {
    expect(originFromEndpoint('https://api.example.com/v1/chat')).toBe('https://api.example.com/*');
    expect(originFromEndpoint('http://localhost:11434/v1/chat/completions')).toBe(
      'http://localhost/*',
    );
    expect(originFromEndpoint('http://127.0.0.1:8080/translate')).toBe('http://127.0.0.1/*');
  });

  it('rejects plain HTTP for non-loopback hosts', () => {
    expect(() => originFromEndpoint('http://api.example.com/translate')).toThrow(/must use HTTPS/);
    expect(() => originFromEndpoint('http://192.168.1.10/translate')).toThrow(/must use HTTPS/);
  });

  it('rejects non-network URL schemes', () => {
    expect(() => originFromEndpoint('file:///tmp/provider')).toThrow(/HTTP or HTTPS/);
    expect(() => originFromEndpoint('javascript:alert(1)')).toThrow(/HTTP or HTTPS/);
  });
});
