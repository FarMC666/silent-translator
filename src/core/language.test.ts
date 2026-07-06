import { describe, it, expect } from 'vitest';
import { normalizeLang, resolveTargetLang, markTargetLangUserSet } from './language';

describe('normalizeLang', () => {
  it('falls back to en for empty input', () => {
    expect(normalizeLang(undefined)).toBe('en');
    expect(normalizeLang('')).toBe('en');
  });

  it('maps Chinese variants', () => {
    expect(normalizeLang('zh')).toBe('zh-CN');
    expect(normalizeLang('zh-CN')).toBe('zh-CN');
    expect(normalizeLang('zh-Hans')).toBe('zh-CN');
    expect(normalizeLang('zh-TW')).toBe('zh-TW');
    expect(normalizeLang('zh-Hant-HK')).toBe('zh-TW');
  });

  it('keeps the primary subtag otherwise', () => {
    expect(normalizeLang('en-US')).toBe('en');
    expect(normalizeLang('fr-FR')).toBe('fr');
  });
});

describe('resolveTargetLang (§8)', () => {
  it('uses browser language when never set by user', () => {
    const lang = resolveTargetLang(
      { targetLang: null, targetLangUserSet: false },
      'zh-CN',
    );
    expect(lang).toBe('zh-CN');
  });

  it('ignores stale targetLang if not user-set', () => {
    const lang = resolveTargetLang(
      { targetLang: 'ja', targetLangUserSet: false },
      'en-US',
    );
    expect(lang).toBe('en');
  });

  it('honors explicit user choice over browser language', () => {
    const lang = resolveTargetLang(
      { targetLang: 'ja', targetLangUserSet: true },
      'en-US',
    );
    expect(lang).toBe('ja');
  });
});

describe('markTargetLangUserSet', () => {
  it('produces a user-set patch', () => {
    expect(markTargetLangUserSet('de')).toEqual({
      targetLang: 'de',
      targetLangUserSet: true,
    });
  });
});
