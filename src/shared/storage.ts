/**
 * Compatibility facade for the settings core.
 *
 * Pure re-exports only (Constitution Principle VII.1): this module must not
 * read or write `chrome.storage`. The chrome-backed store lives in
 * `src/background/settings/store.ts` and is reached through runtime messages.
 */

import { DEFAULT_SETTINGS } from './settings/schema.ts';
import { resolveSettings } from './settings/merge.ts';
import type { ExtensionSettings } from './types.ts';

export {
  DEFAULT_AUTO_CORRECTION_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_TRANSLATION_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  sanitizeAutoCorrectionSettings,
  sanitizeSettings,
  sanitizeTranslationSettings,
} from './settings/schema.ts';
export { mergeSettings, resolveSettings } from './settings/merge.ts';
export {
  needsNormalization,
  normalizeLegacySettings,
  unwrapLegacyPayload,
} from './settings/migrate.ts';
export { SettingsWriteError, isSettingsWriteError } from './settings/errors.ts';

/**
 * Backwards-compatible shallow entry point: validate an arbitrary stored value
 * over the defaults. Kept for existing consumers; new code uses
 * `resolveSettings`/`mergeSettings` directly.
 */
export function mergeExtensionSettings(raw: unknown): ExtensionSettings {
  return resolveSettings(DEFAULT_SETTINGS, raw);
}
