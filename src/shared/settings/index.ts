/**
 * Pure settings core. Every export here is free of `chrome.*` and I/O.
 * The chrome-backed store lives in `src/background/settings/store.ts`.
 */

export {
  DEFAULT_AUTO_CORRECTION_SETTINGS,
  DEFAULT_DEBOUNCE_MS,
  DEFAULT_KEEP_ALIVE,
  DEFAULT_MIN_TEXT_LENGTH,
  DEFAULT_MODEL,
  DEFAULT_NUM_CTX,
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_SETTINGS,
  DEFAULT_TEMPERATURE,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TRANSLATION_MODEL,
  DEFAULT_TRANSLATION_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  SUPPORTED_LANGUAGE_CODES,
  isValidCorrectionMode,
  isValidSupportedLanguage,
  sanitizeAutoCorrectionSettings,
  sanitizeEndpoint,
  sanitizeSettings,
  sanitizeTranslationSettings,
} from './schema.ts';
export { deepMerge, mergeSettings, resolveSettings } from './merge.ts';
export {
  needsNormalization,
  normalizeLegacySettings,
  unwrapLegacyPayload,
  type NormalizedMigration,
} from './migrate.ts';
export {
  SettingsWriteError,
  isSettingsWriteError,
  type SettingsArea,
  type SettingsOperation,
} from './errors.ts';
export type { DeepPartial, MigrationChoice } from '../types.ts';
