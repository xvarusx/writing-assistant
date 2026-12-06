import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_SCHEMA_VERSION } from '../../src/shared/settings/schema.ts';
import { SettingsWriteError } from '../../src/shared/settings/errors.ts';
import type { LanguageCode } from '../../src/shared/types.ts';
import { splitSettings } from '../../src/background/settings/storage.ts';
import {
  invalidateSettingsCache,
  loadSettings,
  saveSettings,
} from '../../src/background/settings/store.ts';

interface FakeArea {
  data: Record<string, unknown>;
  reject: Error | null;
}

function pickKeys(data: Record<string, unknown>, keys: unknown): Record<string, unknown> {
  if (keys === null || keys === undefined) {
    return { ...data };
  }
  const list = Array.isArray(keys) ? keys : [keys];
  const result: Record<string, unknown> = {};
  for (const key of list) {
    if (typeof key === 'string' && key in data) {
      result[key] = data[key];
    }
  }
  return result;
}

function makeArea(): FakeArea {
  return { data: {}, reject: null };
}

function installChrome(syncArea: FakeArea, localArea: FakeArea) {
  function areaApi(area: FakeArea) {
    return {
      get: vi.fn((keys: unknown) => Promise.resolve(pickKeys(area.data, keys))),
      set: vi.fn((items: Record<string, unknown>) => {
        if (area.reject) {
          return Promise.reject(area.reject);
        }
        Object.assign(area.data, items);
        return Promise.resolve();
      }),
      remove: vi.fn((key: string) => {
        Reflect.deleteProperty(area.data, key);
        return Promise.resolve();
      }),
    };
  }

  const chromeMock = {
    storage: {
      sync: areaApi(syncArea),
      local: areaApi(localArea),
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  };
  vi.stubGlobal('chrome', chromeMock);
  return chromeMock;
}

describe('background settings store', () => {
  let syncArea: FakeArea;
  let localArea: FakeArea;

  beforeEach(() => {
    invalidateSettingsCache();
    syncArea = makeArea();
    localArea = makeArea();
    installChrome(syncArea, localArea);
  });

  afterEach(() => {
    invalidateSettingsCache();
    vi.unstubAllGlobals();
  });

  it('persists the selected model provider in sync settings', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      modelProvider: 'llama.cpp' as const,
      ollamaEndpoint: 'http://127.0.0.1:8080/v1',
    };
    const split = splitSettings(settings);

    expect(split.sync.modelProvider).toBe('llama.cpp');
    expect(split.sync.ollamaEndpoint).toBe('http://127.0.0.1:8080/v1');
  });

  it('reads the split sync and local areas and re-joins autoCorrectionSettings', async () => {
    const split = splitSettings(DEFAULT_SETTINGS);
    syncArea.data['settings.sync'] = {
      ...split.sync,
      model: 'split:1b',
      autoCorrectionSettings: { ...split.sync.autoCorrectionSettings, enabled: true },
    };
    localArea.data['settings.local'] = {
      ...split.local,
      translationSettings: { ...split.local.translationSettings, targetLanguage: 'de' },
      autoCorrectionSettings: {
        ...split.local.autoCorrectionSettings,
        ignoreList: ['teh'],
      },
    };

    const settings = await loadSettings({ migrate: false });

    expect(settings.model).toBe('split:1b');
    expect(settings.translationSettings.targetLanguage).toBe('de');
    expect(settings.autoCorrectionSettings.enabled).toBe(true);
    expect(settings.autoCorrectionSettings.ignoreList).toEqual(['teh']);
  });

  it('uses defaults for a missing storage area', async () => {
    const split = splitSettings(DEFAULT_SETTINGS);
    syncArea.data['settings.sync'] = { ...split.sync, model: 'only-sync:1b' };

    const settings = await loadSettings({ migrate: false });

    expect(settings.model).toBe('only-sync:1b');
    expect(settings.translationSettings).toEqual(DEFAULT_SETTINGS.translationSettings);
  });

  it('deep-merges a partial save into the previous snapshot and re-reads it', async () => {
    await saveSettings({ model: 'first:1b' });
    const saved = await saveSettings({ translationSettings: { targetLanguage: 'fr' } });

    expect(saved.model).toBe('first:1b');
    expect(saved.translationSettings.targetLanguage).toBe('fr');
    expect(saved.translationSettings.sourceLanguage).toBe(
      DEFAULT_SETTINGS.translationSettings.sourceLanguage,
    );

    invalidateSettingsCache();
    const reloaded = await loadSettings({ migrate: false });
    expect(reloaded).toEqual(saved);
  });

  it('writes both areas with the schema version', async () => {
    await saveSettings({ model: 'written:1b' });

    const sync = syncArea.data['settings.sync'] as Record<string, unknown>;
    const local = localArea.data['settings.local'] as Record<string, unknown>;
    expect(sync['model']).toBe('written:1b');
    expect(sync['schemaVersion']).toBe(SETTINGS_SCHEMA_VERSION);
    expect(local['schemaVersion']).toBe(SETTINGS_SCHEMA_VERSION);
  });

  it('surfaces a rejected write as SettingsWriteError with the failing area', async () => {
    syncArea.reject = new Error('QUOTA_BYTES quota exceeded');

    await expect(saveSettings({ model: 'blocked:1b' })).rejects.toBeInstanceOf(SettingsWriteError);

    await expect(saveSettings({ model: 'blocked:1b' })).rejects.toMatchObject({
      area: 'sync',
      operation: 'write',
      message: 'QUOTA_BYTES quota exceeded',
    });
  });

  it('migrates a bare legacy settings key into the split areas and deletes it', async () => {
    syncArea.data['settings'] = {
      enabled: true,
      model: 'legacy:1b',
      autoCorrectEnabled: true,
    };

    const settings = await loadSettings();

    expect(settings.model).toBe('legacy:1b');
    expect(settings.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
    expect(syncArea.data['settings.sync']).toBeDefined();
    expect(localArea.data['settings.local']).toBeDefined();
    expect(localArea.data['settings.migration']).toBeDefined();
    expect(syncArea.data['settings']).toBeUndefined();
  });

  it('keeps a fully normalized v2 payload unchanged without rewriting', async () => {
    const split = splitSettings(DEFAULT_SETTINGS);
    syncArea.data['settings.sync'] = split.sync;
    localArea.data['settings.local'] = split.local;

    const settings = await loadSettings();

    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(syncArea.data['settings.sync']).toEqual(split.sync);
  });

  it('keeps the sync payload under the 8 KB per-item limit for a maximal local payload', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      excludedDomains: Array.from(
        { length: 200 },
        (_, index) => `site${String(index)}.example.com`,
      ),
      excludedSelectors: Array.from({ length: 200 }, (_, index) => `.composer-${String(index)}`),
      liveSpellingSiteOverrides: Object.fromEntries(
        Array.from({ length: 200 }, (_, index) => [
          `site${String(index)}.example.com`,
          index % 2 === 0,
        ]),
      ),
      translationSettings: {
        ...DEFAULT_SETTINGS.translationSettings,
        recentlyUsedTargets: ['en', 'fr', 'de', 'es', 'it'] as LanguageCode[],
        perSiteOverrides: Object.fromEntries(
          Array.from({ length: 200 }, (_, index) => [
            `site${String(index)}.example.com`,
            'fr' as const,
          ]),
        ),
      },
      customPromptTemplates: Array.from({ length: 50 }, (_, index) => ({
        id: `template-${String(index)}`,
        name: `Template ${String(index)}`.repeat(4),
        instruction: 'Rewrite this text with a careful, formal tone. '.repeat(8),
        createdAt: index,
      })),
      autoCorrectionSettings: {
        ...DEFAULT_SETTINGS.autoCorrectionSettings,
        ignoreList: Array.from({ length: 500 }, (_, index) => `word${String(index)}`),
        perSiteDisabled: Object.fromEntries(
          Array.from({ length: 200 }, (_, index) => [`site${String(index)}.example.com`, true]),
        ),
      },
    };

    const { sync } = splitSettings(settings);
    const bytes = new TextEncoder().encode(JSON.stringify(sync)).length;

    expect(bytes).toBeLessThan(8192);
  });

  it('retains legacy data and throws when migration persistence fails', async () => {
    localArea.reject = new Error('storage write failed');
    syncArea.data['settings'] = { model: 'legacy:1b' };

    await expect(loadSettings()).rejects.toMatchObject({
      name: 'SettingsWriteError',
      area: 'local',
      operation: 'write',
      message: 'storage write failed',
    });

    expect(syncArea.data['settings']).toEqual({ model: 'legacy:1b' });
    expect(localArea.data['settings.local']).toBeUndefined();
  });
});
