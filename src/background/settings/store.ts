/**
 * Background settings store: owns every settings read, write, migration, and
 * storage subscription. UI, popup, and content reach it through the runtime
 * message API; they never import this module.
 */

import { getChromeApi } from '../../lib/runtime.ts';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../shared/settings/schema.ts';
import { mergeSettings, resolveSettings } from '../../shared/settings/merge.ts';
import { needsNormalization, normalizeLegacySettings } from '../../shared/settings/migrate.ts';
import { SettingsWriteError } from '../../shared/settings/errors.ts';
import { SETTINGS_SCHEMA_VERSION } from '../../shared/settings/schema.ts';
import type {
  AutoCorrectionSettings,
  DeepPartial,
  ExtensionSettings,
  SavedPromptTemplate,
  TranslationSettings,
} from '../../shared/types.ts';
import {
  LOCAL_KEY,
  SYNC_KEY,
  joinSettings,
  readRawSettings,
  removeLegacySettings,
  writeMigrationRecord,
  writeStoredSettings,
  type RawStoredSettings,
} from './storage.ts';

export interface LoadSettingsOptions {
  /** Run v1→v2 migration/normalization before returning. Default: true. */
  migrate?: boolean;
}

export interface SaveSettingsOptions {
  /** The patch is a complete snapshot; still validated and merged. */
  replace?: boolean;
}

export interface SettingsSubscription {
  unsubscribe(): void;
}

let cached: ExtensionSettings | null = null;
let migrationInFlight: Promise<ExtensionSettings> | null = null;

function legacyPayload(raw: RawStoredSettings): unknown {
  if (raw.legacySync !== undefined) {
    return raw.legacySync;
  }
  if (raw.legacyLocal !== undefined) {
    return raw.legacyLocal;
  }
  return undefined;
}

interface ResolvedStoredSettings {
  settings: ExtensionSettings;
  needsMigration: boolean;
}

async function readResolvedSettings(): Promise<ResolvedStoredSettings> {
  const raw = await readRawSettings();
  const legacy = legacyPayload(raw);
  const hasStoredPayload = raw.sync !== undefined || raw.local !== undefined;

  if (legacy === undefined && !hasStoredPayload) {
    return { settings: DEFAULT_SETTINGS, needsMigration: false };
  }

  const joined = legacy === undefined ? joinSettings(raw.sync, raw.local) : legacy;
  const settings = resolveSettings(DEFAULT_SETTINGS, joined);
  const needsMigration = legacy !== undefined || (hasStoredPayload && needsNormalization(joined));
  return { settings, needsMigration };
}

/** Read defaults → saved, validating every field, then migrate when requested. */
export async function loadSettings(options: LoadSettingsOptions = {}): Promise<ExtensionSettings> {
  try {
    const { settings, needsMigration } = await readResolvedSettings();
    if (needsMigration && options.migrate !== false) {
      return await migrateSettings();
    }
    cached = settings;
    return settings;
  } catch (error) {
    if (error instanceof SettingsWriteError) {
      throw error;
    }
    // Storage unavailable (e.g. content page without extension context):
    // degrade to defaults rather than blocking the UI or engine.
    cached = DEFAULT_SETTINGS;
    return DEFAULT_SETTINGS;
  }
}

/**
 * Orchestrate persist-then-delete. Legacy keys are removed only after the v2
 * payload is stored successfully, so a failed migration retries next load.
 */
export async function migrateSettings(): Promise<ExtensionSettings> {
  if (migrationInFlight !== null) {
    return migrationInFlight;
  }

  migrationInFlight = (async () => {
    const raw = await readRawSettings();
    const legacy = legacyPayload(raw);
    const joined = legacy === undefined ? joinSettings(raw.sync, raw.local) : legacy;
    const { settings, choices } = normalizeLegacySettings(joined);

    await writeStoredSettings(settings);
    await writeMigrationRecord({
      from: 1,
      to: SETTINGS_SCHEMA_VERSION,
      completedAt: Date.now(),
      choices,
    });
    await removeLegacySettings();

    cached = settings;
    return settings;
  })().finally(() => {
    migrationInFlight = null;
  });

  return migrationInFlight;
}

/** Deep-merge a partial patch, validate, persist, and return the persisted result. */
export async function saveSettings(
  patch: DeepPartial<ExtensionSettings>,
  _options: SaveSettingsOptions = {},
): Promise<ExtensionSettings> {
  const current = cached ?? (await loadSettings());
  const next = mergeSettings(current, patch);

  try {
    await writeStoredSettings(next);
  } catch (error) {
    // Report the actual persisted snapshot on the next read, then rethrow the
    // real area/write failure instead of pretending the save succeeded.
    await loadSettings({ migrate: false }).catch(() => undefined);
    throw error;
  }

  cached = next;
  return next;
}

/** Subscribe to changes across both storage areas. */
export function subscribeSettings(
  listener: (settings: ExtensionSettings) => void,
): SettingsSubscription {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage.onChanged) {
    return { unsubscribe: () => undefined };
  }

  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    const changed =
      (areaName === 'sync' && changes[SYNC_KEY] !== undefined) ||
      (areaName === 'local' && changes[LOCAL_KEY] !== undefined);
    if (!changed) {
      return;
    }
    void loadSettings({ migrate: false }).then(listener);
  };

  chromeApi.storage.onChanged.addListener(handler);
  return {
    unsubscribe: () => {
      chromeApi.storage.onChanged.removeListener(handler);
    },
  };
}

export async function updateTranslationSettings(
  patch: Partial<TranslationSettings>,
): Promise<TranslationSettings> {
  const settings = await saveSettings({ translationSettings: patch });
  return settings.translationSettings;
}

export async function updateAutoCorrectionSettings(
  patch: Partial<AutoCorrectionSettings>,
): Promise<AutoCorrectionSettings> {
  const settings = await saveSettings({ autoCorrectionSettings: patch });
  return settings.autoCorrectionSettings;
}

export async function updatePromptTemplates(
  templates: SavedPromptTemplate[],
): Promise<SavedPromptTemplate[]> {
  const settings = await saveSettings({ customPromptTemplates: templates });
  return settings.customPromptTemplates;
}

/** Force the next read to come from storage (used after an external write). */
export function invalidateSettingsCache(): void {
  cached = null;
}

/** Replace the in-memory cache; used by tests and after a confirmed write. */
export function primeSettingsCache(settings: unknown): ExtensionSettings {
  cached = sanitizeSettings(settings);
  return cached;
}
