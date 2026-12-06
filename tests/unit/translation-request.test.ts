import { describe, expect, it } from 'vitest';
import { resolveTranslationRequest, rememberTarget } from '../../src/shared/translation.ts';
import { DEFAULT_TRANSLATION_SETTINGS } from '../../src/shared/settings/schema.ts';

describe('translation request preferences', () => {
  it('uses the configured target language', () => {
    const result = resolveTranslationRequest(
      { ...DEFAULT_TRANSLATION_SETTINGS, sourceLanguage: 'en', targetLanguage: 'de' },
      'en',
      'example.com',
    );

    expect(result).toEqual({ sourceLanguage: 'en', targetLanguage: 'de' });
  });

  it('prefers a per-site override, then an explicit UI selection', () => {
    const settings = {
      ...DEFAULT_TRANSLATION_SETTINGS,
      targetLanguage: 'de' as const,
      perSiteOverrides: { 'mail.example.com': 'fr' as const },
    };

    expect(resolveTranslationRequest(settings, 'en', 'mail.example.com').targetLanguage).toBe('fr');
    expect(resolveTranslationRequest(settings, 'en', 'mail.example.com', 'it').targetLanguage).toBe(
      'it',
    );
  });

  it('resolves auto source detection and falls back to English when unknown', () => {
    expect(
      resolveTranslationRequest(DEFAULT_TRANSLATION_SETTINGS, 'fr', 'example.com').sourceLanguage,
    ).toBe('fr');
    expect(
      resolveTranslationRequest(DEFAULT_TRANSLATION_SETTINGS, 'unknown', 'example.com')
        .sourceLanguage,
    ).toBe('en');
  });

  it('keeps recently used targets bounded to five, most recent first', () => {
    expect(rememberTarget(['fr', 'de'], 'fr')).toEqual(['fr', 'de']);
    expect(
      rememberTarget(
        ['a' as never, 'b' as never, 'c' as never, 'd' as never, 'e' as never],
        'f' as never,
      ),
    ).toEqual(['f', 'a', 'b', 'c', 'd']);
  });
});
