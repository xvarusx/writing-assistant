import { sanitizeSettings } from './schema.ts';
import type { DeepPartial, ExtensionSettings } from '../types.ts';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Recursively merge a partial patch over a base snapshot.
 *
 * Arrays are replaced, never concatenated (explicit replace semantics for
 * ignore lists, prompt templates and target-language history). Unknown values
 * are carried through here and dropped by validation afterwards.
 */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === undefined) {
    return base;
  }
  if (!isPlainRecord(patch)) {
    return patch as T;
  }
  const baseRecord: Record<string, unknown> = isPlainRecord(base) ? base : {};
  const result: Record<string, unknown> = { ...baseRecord };
  for (const [key, patchValue] of Object.entries(patch)) {
    if (patchValue === undefined) {
      continue;
    }
    const baseValue = baseRecord[key];
    result[key] =
      isPlainRecord(patchValue) && !Array.isArray(patchValue)
        ? deepMerge(baseValue, patchValue)
        : patchValue;
  }
  return result as T;
}

/** Merge a partial patch into a complete snapshot and validate the result. */
export function mergeSettings(
  current: ExtensionSettings,
  patch: DeepPartial<ExtensionSettings>,
): ExtensionSettings {
  return sanitizeSettings(deepMerge(current, patch));
}

/** defaults → saved → edits, validating after the merged layers. */
export function resolveSettings(
  defaults: ExtensionSettings,
  saved: unknown,
  edits?: DeepPartial<ExtensionSettings>,
): ExtensionSettings {
  const withSaved = deepMerge(defaults, saved);
  return sanitizeSettings(edits === undefined ? withSaved : deepMerge(withSaved, edits));
}
