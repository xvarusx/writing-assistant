import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/default.ts';
import { mergeExtensionSettings } from '../../src/shared/storage.ts';

describe('model settings sanitization', () => {
  it('trims both model values', () => {
    const settings = mergeExtensionSettings({
      model: '  qwen3:4b  ',
      translationModel: '  translategemma:4b  ',
    });

    expect(settings.model).toBe('qwen3:4b');
    expect(settings.translationModel).toBe('translategemma:4b');
  });

  it('falls back per field for empty values without resetting the other', () => {
    const settings = mergeExtensionSettings({
      model: '   ',
      translationModel: 'custom:2b',
    });

    expect(settings.model).toBe(DEFAULT_SETTINGS.model);
    expect(settings.translationModel).toBe('custom:2b');
  });

  it('falls back for non-string values and preserves unknown installed names', () => {
    const settings = mergeExtensionSettings({
      model: 42,
      translationModel: 'not-installed:1b',
    });

    expect(settings.model).toBe(DEFAULT_SETTINGS.model);
    expect(settings.translationModel).toBe('not-installed:1b');
  });

  it('keeps both fields independent and allows the same model twice', () => {
    const same = mergeExtensionSettings({
      model: 'same:1b',
      translationModel: 'same:1b',
    });
    expect(same.model).toBe('same:1b');
    expect(same.translationModel).toBe('same:1b');
  });
});
