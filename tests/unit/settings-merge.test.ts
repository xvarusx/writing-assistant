import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/settings/schema.ts';
import { mergeSettings, resolveSettings } from '../../src/shared/settings/merge.ts';

describe('settings merge semantics', () => {
  it('resolves defaults → saved → edits in order', () => {
    const settings = resolveSettings(
      DEFAULT_SETTINGS,
      { model: 'saved:1b', debounceMs: 2000 },
      { model: 'edited:1b' },
    );

    expect(settings.model).toBe('edited:1b');
    expect(settings.debounceMs).toBe(2000);
  });

  it('deep merges partial writes and leaves omitted groups untouched', () => {
    const current = mergeSettings(DEFAULT_SETTINGS, {
      translationSettings: { targetLanguage: 'de', showDetectedLanguage: false },
    });

    const next = mergeSettings(current, {
      translationSettings: { targetLanguage: 'fr' },
    });

    expect(next.translationSettings.targetLanguage).toBe('fr');
    expect(next.translationSettings.sourceLanguage).toBe(
      DEFAULT_SETTINGS.translationSettings.sourceLanguage,
    );
    expect(next.translationSettings.showDetectedLanguage).toBe(false);
  });

  it('replaces arrays instead of concatenating them', () => {
    const current = mergeSettings(DEFAULT_SETTINGS, {
      excludedDomains: ['a.com', 'b.com'],
      autoCorrectionSettings: { ignoreList: ['one', 'two'] },
    });

    const next = mergeSettings(current, {
      excludedDomains: ['c.com'],
      autoCorrectionSettings: { ignoreList: ['three'] },
    });

    expect(next.excludedDomains).toEqual(['c.com']);
    expect(next.autoCorrectionSettings.ignoreList).toEqual(['three']);
    expect(next.autoCorrectionSettings.enabled).toBe(current.autoCorrectionSettings.enabled);
  });

  it('falls back per field while valid siblings survive', () => {
    const next = mergeSettings(DEFAULT_SETTINGS, {
      numCtx: 999_999,
      model: '   ',
      temperature: 0.44,
      translationSettings: { targetLanguage: 'not-a-language' as never },
    });

    expect(next.numCtx).toBe(8192);
    expect(next.model).toBe(DEFAULT_SETTINGS.model);
    expect(next.temperature).toBe(0.4);
    expect(next.translationSettings.targetLanguage).toBe(
      DEFAULT_SETTINGS.translationSettings.targetLanguage,
    );
  });

  it('mergeSettings(current, {}) is structurally equal to current', () => {
    expect(mergeSettings(DEFAULT_SETTINGS, {})).toEqual(DEFAULT_SETTINGS);
  });

  it('never leaves a field undefined', () => {
    const next = mergeSettings(DEFAULT_SETTINGS, {
      autoCorrectionSettings: {},
    });
    expect(Object.values(next).every((value) => value !== undefined)).toBe(true);
    expect(Object.values(next.translationSettings).every((value) => value !== undefined)).toBe(
      true,
    );
  });
});
