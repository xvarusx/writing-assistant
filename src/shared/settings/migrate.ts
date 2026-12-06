/**
 * Pure v1→v2 legacy transform.
 *
 * Reading, writing and the single-flight guard live in the background store;
 * this module only recognizes legacy shapes and returns a normalized payload.
 * Per-language flattening is added with the final v2 shape.
 */

import { sanitizeSettings, SETTINGS_SCHEMA_VERSION } from './schema.ts';
import type { ExtensionSettings, MigrationChoice } from '../types.ts';

export interface NormalizedMigration {
  settings: ExtensionSettings;
  choices: MigrationChoice[];
  changed: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** v1 stored the whole snapshot under one bare `settings` key. */
export function unwrapLegacyPayload(value: unknown): unknown {
  if (isPlainRecord(value) && isPlainRecord(value['settings'])) {
    return value['settings'];
  }
  return value;
}

/**
 * True when the payload still contains legacy-only fields or predates the v2
 * schema. Runs even when `schemaVersion === 2` because a US2-shaped payload can
 * carry the legacy fields.
 */
export function needsNormalization(value: unknown): boolean {
  const raw = unwrapLegacyPayload(value);
  if (!isPlainRecord(raw)) {
    return true;
  }
  if (raw['schemaVersion'] !== SETTINGS_SCHEMA_VERSION) {
    return true;
  }
  if (raw !== value) {
    return true;
  }
  return (
    isPlainRecord(raw['perLanguageSettings']) ||
    isPlainRecord(raw['perLanguageLastUsedAt']) ||
    isPlainRecord(raw['perLanguage']) ||
    isPlainRecord(raw['languageSpecific'])
  );
}

/**
 * Normalize any recognized legacy shape into a complete v2 snapshot.
 *
 * Idempotent: a fully normalized payload comes back with `changed: false`.
 */
export function normalizeLegacySettings(legacy: unknown): NormalizedMigration {
  const changed = needsNormalization(legacy);
  const raw = unwrapLegacyPayload(legacy);
  const settings = sanitizeSettings(raw);
  return { settings, choices: [], changed };
}
