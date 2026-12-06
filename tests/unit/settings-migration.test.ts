import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_SCHEMA_VERSION } from '../../src/shared/settings/schema.ts';
import { needsNormalization, normalizeLegacySettings } from '../../src/shared/settings/migrate.ts';

const LEGACY_V1 = {
  enabled: true,
  model: 'legacy:1b',
  defaultLanguage: 'fr',
  autoCorrectEnabled: true,
  customPromptTemplates: [{ id: 'a', name: 'A', instruction: 'Do A', createdAt: 1 }],
};

describe('legacy settings migration', () => {
  it('normalizes a bare legacy `settings` payload and tags the schema version', () => {
    const { settings, changed } = normalizeLegacySettings({ settings: LEGACY_V1 });

    expect(changed).toBe(true);
    expect(settings.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
    expect(settings.model).toBe('legacy:1b');
    expect(settings.defaultLanguage).toBe('fr');
    expect(settings.customPromptTemplates).toHaveLength(1);
  });

  it('recognizes a legacy flat payload without the wrapper', () => {
    const { settings, changed } = normalizeLegacySettings(LEGACY_V1);
    expect(changed).toBe(true);
    expect(settings.enabled).toBe(true);
  });

  it('returns a fully normalized v2 payload unchanged (idempotent)', () => {
    const { settings, choices, changed } = normalizeLegacySettings(DEFAULT_SETTINGS);

    expect(changed).toBe(false);
    expect(choices).toEqual([]);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(needsNormalization(DEFAULT_SETTINGS)).toBe(false);
  });

  it('flags legacy per-language groups for shape normalization even at v2', () => {
    const payload = {
      ...DEFAULT_SETTINGS,
      schemaVersion: 2,
      perLanguageSettings: { en: { suggestionsEnabled: true }, fr: {} },
    };

    expect(needsNormalization(payload)).toBe(true);
    const { settings, changed } = normalizeLegacySettings(payload);
    expect(changed).toBe(true);
    expect('perLanguageSettings' in settings).toBe(false);
  });

  it('does not recognize a partial v2 payload as legacy', () => {
    expect(needsNormalization({ schemaVersion: 2, model: 'x:1b' })).toBe(false);
  });
});
