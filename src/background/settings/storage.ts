/**
 * Settings storage adapter: the only place that maps settings onto
 * `chrome.storage` keys. Reads/writes go local first, then sync, so an
 * unbounded local payload cannot be blocked by the 8 KB sync item limit.
 */

import { getChromeApi } from '../../lib/runtime.ts';
import { SettingsWriteError } from '../../shared/settings/errors.ts';
import { SETTINGS_SCHEMA_VERSION } from '../../shared/settings/schema.ts';
import type { ExtensionSettings, MigrationChoice } from '../../shared/types.ts';

export const SYNC_KEY = 'settings.sync';
export const LOCAL_KEY = 'settings.local';
export const MIGRATION_KEY = 'settings.migration';
export const LEGACY_KEY = 'settings';

export interface StoredSyncSettings {
  schemaVersion: number;
  enabled: ExtensionSettings['enabled'];
  ollamaEndpoint: ExtensionSettings['ollamaEndpoint'];
  modelProvider: ExtensionSettings['modelProvider'];
  model: ExtensionSettings['model'];
  translationModel: ExtensionSettings['translationModel'];
  defaultLanguage: ExtensionSettings['defaultLanguage'];
  supportedLanguages: ExtensionSettings['supportedLanguages'];
  correctionMode: ExtensionSettings['correctionMode'];
  debounceMs: ExtensionSettings['debounceMs'];
  minTextLength: ExtensionSettings['minTextLength'];
  autoCorrectEnabled: ExtensionSettings['autoCorrectEnabled'];
  suggestionsEnabled: ExtensionSettings['suggestionsEnabled'];
  keepAlive: ExtensionSettings['keepAlive'];
  numCtx: ExtensionSettings['numCtx'];
  temperature: ExtensionSettings['temperature'];
  requestTimeoutMs: ExtensionSettings['requestTimeoutMs'];
  liveSpellingEnabled: ExtensionSettings['liveSpellingEnabled'];
  webmailInsertionEnabled: ExtensionSettings['webmailInsertionEnabled'];
  webmailInsertionFallbackNotify: ExtensionSettings['webmailInsertionFallbackNotify'];
  lastRewriteOption: ExtensionSettings['lastRewriteOption'];
  autoCorrectionSettings: {
    enabled: boolean;
    showHighlight: boolean;
    highlightDurationMs: number;
  };
}

export interface StoredLocalSettings {
  schemaVersion: number;
  liveSpellingSiteOverrides: ExtensionSettings['liveSpellingSiteOverrides'];
  excludedDomains: ExtensionSettings['excludedDomains'];
  excludedSelectors: ExtensionSettings['excludedSelectors'];
  translationSettings: ExtensionSettings['translationSettings'];
  customPromptTemplates: ExtensionSettings['customPromptTemplates'];
  autoCorrectionSettings: {
    ignoreList: string[];
    perSiteDisabled: Record<string, boolean>;
    perLanguageEnabled: Record<string, boolean>;
  };
}

export interface RawStoredSettings {
  sync: unknown;
  local: unknown;
  legacySync: unknown;
  legacyLocal: unknown;
}

export interface MigrationRecord {
  from: number;
  to: number;
  completedAt: number;
  choices: MigrationChoice[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Split one complete snapshot into the sync and local payloads. */
export function splitSettings(settings: ExtensionSettings): {
  sync: StoredSyncSettings;
  local: StoredLocalSettings;
} {
  const auto = settings.autoCorrectionSettings;
  return {
    sync: {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      enabled: settings.enabled,
      ollamaEndpoint: settings.ollamaEndpoint,
      modelProvider: settings.modelProvider ?? 'ollama',
      model: settings.model,
      translationModel: settings.translationModel,
      defaultLanguage: settings.defaultLanguage,
      supportedLanguages: settings.supportedLanguages,
      correctionMode: settings.correctionMode,
      debounceMs: settings.debounceMs,
      minTextLength: settings.minTextLength,
      autoCorrectEnabled: settings.autoCorrectEnabled,
      suggestionsEnabled: settings.suggestionsEnabled,
      keepAlive: settings.keepAlive,
      numCtx: settings.numCtx,
      temperature: settings.temperature,
      requestTimeoutMs: settings.requestTimeoutMs,
      liveSpellingEnabled: settings.liveSpellingEnabled,
      webmailInsertionEnabled: settings.webmailInsertionEnabled,
      webmailInsertionFallbackNotify: settings.webmailInsertionFallbackNotify,
      lastRewriteOption: settings.lastRewriteOption,
      autoCorrectionSettings: {
        enabled: auto.enabled,
        showHighlight: auto.showHighlight,
        highlightDurationMs: auto.highlightDurationMs,
      },
    },
    local: {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      liveSpellingSiteOverrides: settings.liveSpellingSiteOverrides,
      excludedDomains: settings.excludedDomains,
      excludedSelectors: settings.excludedSelectors,
      translationSettings: settings.translationSettings,
      customPromptTemplates: settings.customPromptTemplates,
      autoCorrectionSettings: {
        ignoreList: auto.ignoreList,
        perSiteDisabled: auto.perSiteDisabled,
        perLanguageEnabled: auto.perLanguageEnabled,
      },
    },
  };
}

/** Re-join the two storage areas into the flat canonical shape. */
export function joinSettings(syncValue: unknown, localValue: unknown): Record<string, unknown> {
  const sync = isRecord(syncValue) ? syncValue : {};
  const local = isRecord(localValue) ? localValue : {};
  const syncAuto = isRecord(sync['autoCorrectionSettings']) ? sync['autoCorrectionSettings'] : {};
  const localAuto = isRecord(local['autoCorrectionSettings'])
    ? local['autoCorrectionSettings']
    : {};
  return {
    ...sync,
    ...local,
    autoCorrectionSettings: { ...syncAuto, ...localAuto },
  };
}

function requireChrome() {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage) {
    throw new SettingsWriteError('Extension storage unavailable.', 'local', 'read');
  }
  return chromeApi;
}

export async function readRawSettings(): Promise<RawStoredSettings> {
  const chromeApi = requireChrome();
  const [syncResult, localResult] = await Promise.all([
    chromeApi.storage.sync.get([SYNC_KEY, LEGACY_KEY]),
    chromeApi.storage.local.get([LOCAL_KEY, LEGACY_KEY]),
  ]);
  return {
    sync: syncResult[SYNC_KEY],
    local: localResult[LOCAL_KEY],
    legacySync: syncResult[LEGACY_KEY],
    legacyLocal: localResult[LEGACY_KEY],
  };
}

async function writeArea(area: 'sync' | 'local', key: string, value: unknown): Promise<void> {
  const chromeApi = requireChrome();
  try {
    await chromeApi.storage[area].set({ [key]: value });
  } catch (error) {
    throw new SettingsWriteError(
      error instanceof Error ? error.message : `Failed to write ${area} settings.`,
      area,
      'write',
      error,
    );
  }
}

export async function writeSyncSettings(value: StoredSyncSettings): Promise<void> {
  await writeArea('sync', SYNC_KEY, value);
}

export async function writeLocalSettings(value: StoredLocalSettings): Promise<void> {
  await writeArea('local', LOCAL_KEY, value);
}

/** Persist both areas, local first. Reports the area that actually failed. */
export async function writeStoredSettings(settings: ExtensionSettings): Promise<void> {
  const { sync, local } = splitSettings(settings);
  await writeLocalSettings(local);
  await writeSyncSettings(sync);
}

export async function writeMigrationRecord(record: MigrationRecord): Promise<void> {
  await writeArea('local', MIGRATION_KEY, record);
}

export async function removeLegacySettings(): Promise<void> {
  const chromeApi = requireChrome();
  try {
    await chromeApi.storage.sync.remove(LEGACY_KEY);
    await chromeApi.storage.local.remove(LEGACY_KEY);
  } catch (error) {
    throw new SettingsWriteError(
      error instanceof Error ? error.message : 'Failed to remove legacy settings.',
      'sync',
      'remove',
      error,
    );
  }
}

export async function readMigrationRecord(): Promise<MigrationRecord | null> {
  const chromeApi = requireChrome();
  const stored = await chromeApi.storage.local.get(MIGRATION_KEY);
  const value = stored[MIGRATION_KEY];
  return isRecord(value) ? (value as unknown as MigrationRecord) : null;
}
