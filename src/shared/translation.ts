/**
 * Pure translation preference helpers shared by the content script and UI.
 * No DOM, no `chrome.*`.
 */

import type { LanguageCode, SupportedLanguage, TranslationSettings } from './types.ts';

export interface ResolvedTranslationRequest {
  sourceLanguage: SupportedLanguage;
  targetLanguage: LanguageCode;
}

/**
 * Resolve the languages for a TRANSLATE_TEXT request from the stored
 * TranslationSettings. A per-site override wins over the global target; an
 * explicit UI selection wins over both. When the source is `auto`, the
 * detected language is used, falling back to English if detection failed.
 */
export function resolveTranslationRequest(
  settings: TranslationSettings,
  detected: LanguageCode | 'unknown',
  hostname: string,
  selectedTarget?: LanguageCode,
): ResolvedTranslationRequest {
  const normalizedHost = hostname.trim().toLowerCase();
  const targetLanguage =
    selectedTarget ?? settings.perSiteOverrides[normalizedHost] ?? settings.targetLanguage;

  const sourceLanguage: SupportedLanguage =
    settings.sourceLanguage !== 'auto'
      ? settings.sourceLanguage
      : detected === 'unknown'
        ? 'en'
        : detected;

  // A request to translate a language into itself is meaningless and rejected
  // by message validation; fall back to the conventional opposite language.
  const effectiveTarget =
    targetLanguage === sourceLanguage ? (sourceLanguage === 'en' ? 'fr' : 'en') : targetLanguage;

  return { sourceLanguage, targetLanguage: effectiveTarget };
}

/** Add a target to the bounded most-recent list (max 5, most recent first). */
export function rememberTarget(
  recentlyUsedTargets: readonly LanguageCode[],
  target: LanguageCode,
): LanguageCode[] {
  return [target, ...recentlyUsedTargets.filter((code) => code !== target)].slice(0, 5);
}
