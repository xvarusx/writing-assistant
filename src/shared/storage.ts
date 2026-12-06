import {
  DEFAULT_SETTINGS,
  DEFAULT_TRANSLATION_SETTINGS,
  DEFAULT_AUTO_CORRECTION_SETTINGS,
} from './default.ts';
import { sanitizeExcludedDomains } from './domains.ts';
import type {
  ExtensionSettings,
  SupportedLanguage,
  CorrectionMode,
  RewriteOptionId,
  SavedPromptTemplate,
  TranslationSettings,
  AutoCorrectionSettings,
  LanguageCode,
} from './types.ts';

const DEBOUNCE_RANGE = { min: 0, max: 10_000 } as const;
const MIN_TEXT_LENGTH_RANGE = { min: 1, max: 500 } as const;
const NUM_CTX_RANGE = { min: 512, max: 8_192 } as const;
const TEMPERATURE_RANGE = { min: 0, max: 2 } as const;
const TIMEOUT_RANGE = { min: 1_000, max: 120_000 } as const;

export function getChromeApi(): typeof chrome | undefined {
  return (globalThis as { chrome?: typeof chrome }).chrome;
}

function isValidSupportedLanguage(value: unknown): value is SupportedLanguage {
  return value === 'auto' || isValidLanguageCode(value as string);
}

function isValidLanguageCode(value: string): value is LanguageCode {
  const validCodes: LanguageCode[] = [
    'en',
    'es',
    'zh',
    'hi',
    'fr',
    'ar',
    'bn',
    'pt',
    'ru',
    'ur',
    'id',
    'de',
    'ja',
    'mr',
    'te',
    'tr',
    'ta',
    'vi',
    'ko',
    'it',
  ];
  return validCodes.includes(value as LanguageCode);
}

function isValidCorrectionMode(value: unknown): value is CorrectionMode {
  return value === 'suggestion' || value === 'automatic';
}

function sanitizeStringArray(value: unknown, fallback: readonly string[]): string[] {
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
    return value;
  }
  return [...fallback];
}

/**
 * Accept only real numbers and numeric strings. `Number(null)` is `0` and
 * `Number(true)` is `1`, so coercing everything would silently turn invalid
 * stored values into valid-looking ones instead of falling back.
 */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function sanitizeNumber(
  value: unknown,
  fallback: number,
  range: { min: number; max: number },
  round: (value: number) => number = Math.round,
): number {
  const num = toFiniteNumber(value);
  if (num === null) {
    return fallback;
  }
  return round(Math.min(range.max, Math.max(range.min, num)));
}

function roundTemperature(value: number): number {
  return Math.round(value * 10) / 10;
}

function sanitizeModel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeSiteOverrides(value: unknown): Record<string, boolean> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.trim().toLowerCase();
    if (normalizedKey && typeof val === 'boolean') {
      result[normalizedKey] = val;
    }
  }
  return result;
}

function sanitizePromptTemplates(value: unknown): SavedPromptTemplate[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item: unknown): item is SavedPromptTemplate => {
      if (typeof item !== 'object' || item === null) {
        return false;
      }
      const candidate = item as Record<string, unknown>;
      return (
        typeof candidate['id'] === 'string' &&
        typeof candidate['name'] === 'string' &&
        typeof candidate['instruction'] === 'string' &&
        typeof candidate['createdAt'] === 'number'
      );
    })
    .slice(0, 50);
}

function sanitizeRewriteOption(value: unknown): RewriteOptionId {
  const validOptions: RewriteOptionId[] = [
    'improve_clarity',
    'fix_grammar',
    'make_professional',
    'shorten',
    'expand',
  ];
  if (typeof value === 'string' && validOptions.includes(value as RewriteOptionId)) {
    return value as RewriteOptionId;
  }
  return 'improve_clarity';
}

function sanitizeTranslationSettings(value: unknown): TranslationSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return DEFAULT_TRANSLATION_SETTINGS;
  }
  const r = value as Record<string, unknown>;
  return {
    sourceLanguage: isValidSupportedLanguage(r.sourceLanguage)
      ? r.sourceLanguage
      : DEFAULT_TRANSLATION_SETTINGS.sourceLanguage,
    targetLanguage: isValidLanguageCode(r.targetLanguage as string)
      ? (r.targetLanguage as LanguageCode)
      : DEFAULT_TRANSLATION_SETTINGS.targetLanguage,
    recentlyUsedTargets: Array.isArray(r.recentlyUsedTargets)
      ? r.recentlyUsedTargets
          .filter((v): v is LanguageCode => typeof v === 'string' && isValidLanguageCode(v))
          .slice(0, 5)
      : DEFAULT_TRANSLATION_SETTINGS.recentlyUsedTargets,
    perSiteOverrides: (() => {
      if (
        typeof r.perSiteOverrides !== 'object' ||
        r.perSiteOverrides === null ||
        Array.isArray(r.perSiteOverrides)
      ) {
        return {};
      }
      const result: Record<string, LanguageCode> = {};
      for (const [key, val] of Object.entries(r.perSiteOverrides as Record<string, unknown>)) {
        const normalizedKey = key.trim().toLowerCase();
        if (normalizedKey && isValidLanguageCode(val as string)) {
          result[normalizedKey] = val as LanguageCode;
        }
      }
      return result;
    })(),
    showDetectedLanguage:
      typeof r.showDetectedLanguage === 'boolean'
        ? r.showDetectedLanguage
        : DEFAULT_TRANSLATION_SETTINGS.showDetectedLanguage,
  };
}

function sanitizeAutoCorrectionSettings(value: unknown): AutoCorrectionSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return DEFAULT_AUTO_CORRECTION_SETTINGS;
  }
  const r = value as Record<string, unknown>;
  const perLanguageEnabled: Record<LanguageCode, boolean> = {} as Record<LanguageCode, boolean>;
  const validCodes: LanguageCode[] = [
    'en',
    'es',
    'zh',
    'hi',
    'fr',
    'ar',
    'bn',
    'pt',
    'ru',
    'ur',
    'id',
    'de',
    'ja',
    'mr',
    'te',
    'tr',
    'ta',
    'vi',
    'ko',
    'it',
  ];
  const perLangEnabledRaw = r.perLanguageEnabled as Record<string, boolean> | undefined;
  for (const code of validCodes) {
    perLanguageEnabled[code] =
      typeof perLangEnabledRaw?.[code] === 'boolean' ? perLangEnabledRaw[code] : true;
  }
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_AUTO_CORRECTION_SETTINGS.enabled,
    ignoreList: Array.isArray(r.ignoreList)
      ? r.ignoreList
          .filter((v): v is string => typeof v === 'string')
          .map((v) => v.toLowerCase())
          .slice(0, 500)
      : DEFAULT_AUTO_CORRECTION_SETTINGS.ignoreList,
    perSiteDisabled: (() => {
      if (
        typeof r.perSiteDisabled === 'object' &&
        r.perSiteDisabled !== null &&
        !Array.isArray(r.perSiteDisabled)
      ) {
        const result: Record<string, boolean> = {};
        for (const [key, val] of Object.entries(r.perSiteDisabled as Record<string, unknown>)) {
          const normalizedKey = key.trim().toLowerCase();
          if (normalizedKey && typeof val === 'boolean') {
            result[normalizedKey] = val;
          }
        }
        return result;
      }
      return DEFAULT_AUTO_CORRECTION_SETTINGS.perSiteDisabled;
    })(),
    perLanguageEnabled,
    showHighlight:
      typeof r.showHighlight === 'boolean'
        ? r.showHighlight
        : DEFAULT_AUTO_CORRECTION_SETTINGS.showHighlight,
    highlightDurationMs: (() => {
      const num = toFiniteNumber(r.highlightDurationMs);
      if (num === null) return DEFAULT_AUTO_CORRECTION_SETTINGS.highlightDurationMs;
      return Math.min(3000, Math.max(500, Math.round(num)));
    })(),
  };
}

export function mergeExtensionSettings(raw: unknown): ExtensionSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return DEFAULT_SETTINGS;
  }
  const r = raw as Record<string, unknown>;

  // Migration from legacy en/fr hardcoded settings
  const legacyDefaultLanguage = r.defaultLanguage;
  const legacySupportedLanguages = r.supportedLanguages;
  const isLegacySettings =
    legacyDefaultLanguage === 'en' ||
    legacyDefaultLanguage === 'fr' ||
    (Array.isArray(legacySupportedLanguages) &&
      legacySupportedLanguages.length === 2 &&
      legacySupportedLanguages.includes('en') &&
      legacySupportedLanguages.includes('fr'));

  let migratedTranslationSettings: TranslationSettings | undefined;
  if (isLegacySettings && !r.translationSettings) {
    const wasFrenchDefault = legacyDefaultLanguage === 'fr';
    const browserLang =
      typeof navigator !== 'undefined' ? navigator.language.slice(0, 2).toLowerCase() : 'en';
    const isBrowserSupported = isValidLanguageCode(browserLang);
    migratedTranslationSettings = {
      sourceLanguage: 'auto',
      targetLanguage: wasFrenchDefault ? 'fr' : isBrowserSupported ? browserLang : 'en',
      recentlyUsedTargets: [],
      perSiteOverrides: {},
      showDetectedLanguage: true,
    };
  }

  return {
    enabled: sanitizeBoolean(r.enabled, DEFAULT_SETTINGS.enabled),
    ollamaEndpoint:
      typeof r.ollamaEndpoint === 'string' ? r.ollamaEndpoint : DEFAULT_SETTINGS.ollamaEndpoint,
    model: sanitizeModel(r.model, DEFAULT_SETTINGS.model),
    translationModel: sanitizeModel(r.translationModel, DEFAULT_SETTINGS.translationModel),
    defaultLanguage: isValidSupportedLanguage(r.defaultLanguage)
      ? r.defaultLanguage
      : DEFAULT_SETTINGS.defaultLanguage,
    supportedLanguages: sanitizeStringArray(
      r.supportedLanguages,
      DEFAULT_SETTINGS.supportedLanguages,
    ) as ExtensionSettings['supportedLanguages'],
    correctionMode: isValidCorrectionMode(r.correctionMode)
      ? r.correctionMode
      : DEFAULT_SETTINGS.correctionMode,
    debounceMs: sanitizeNumber(r.debounceMs, DEFAULT_SETTINGS.debounceMs, DEBOUNCE_RANGE),
    minTextLength: sanitizeNumber(
      r.minTextLength,
      DEFAULT_SETTINGS.minTextLength,
      MIN_TEXT_LENGTH_RANGE,
    ),
    autoCorrectEnabled: sanitizeBoolean(r.autoCorrectEnabled, DEFAULT_SETTINGS.autoCorrectEnabled),
    suggestionsEnabled: sanitizeBoolean(r.suggestionsEnabled, DEFAULT_SETTINGS.suggestionsEnabled),
    excludedDomains: sanitizeExcludedDomains(r.excludedDomains, DEFAULT_SETTINGS.excludedDomains),
    excludedSelectors: sanitizeStringArray(r.excludedSelectors, DEFAULT_SETTINGS.excludedSelectors),
    keepAlive: typeof r.keepAlive === 'string' ? r.keepAlive : DEFAULT_SETTINGS.keepAlive,
    numCtx: sanitizeNumber(r.numCtx, DEFAULT_SETTINGS.numCtx, NUM_CTX_RANGE),
    temperature: sanitizeNumber(
      r.temperature,
      DEFAULT_SETTINGS.temperature,
      TEMPERATURE_RANGE,
      roundTemperature,
    ),
    requestTimeoutMs: sanitizeNumber(
      r.requestTimeoutMs,
      DEFAULT_SETTINGS.requestTimeoutMs,
      TIMEOUT_RANGE,
    ),
    // Live spelling settings
    liveSpellingEnabled: sanitizeBoolean(
      r.liveSpellingEnabled,
      DEFAULT_SETTINGS.liveSpellingEnabled,
    ),
    liveSpellingSiteOverrides: sanitizeSiteOverrides(r.liveSpellingSiteOverrides),
    // Webmail insertion settings
    webmailInsertionEnabled: sanitizeBoolean(
      r.webmailInsertionEnabled,
      DEFAULT_SETTINGS.webmailInsertionEnabled,
    ),
    webmailInsertionFallbackNotify: sanitizeBoolean(
      r.webmailInsertionFallbackNotify,
      DEFAULT_SETTINGS.webmailInsertionFallbackNotify,
    ),
    // Translation settings
    translationSettings:
      migratedTranslationSettings ?? sanitizeTranslationSettings(r.translationSettings),
    // Auto-correction settings
    autoCorrectionSettings: sanitizeAutoCorrectionSettings(r.autoCorrectionSettings),
    // Quick Actions Menu settings
    customPromptTemplates: sanitizePromptTemplates(r.customPromptTemplates),
    lastRewriteOption: sanitizeRewriteOption(r.lastRewriteOption),
  };
}

export async function loadSettingsFromStorage(): Promise<ExtensionSettings> {
  const chromeApi = getChromeApi();
  if (!chromeApi) {
    return DEFAULT_SETTINGS;
  }

  try {
    // Try sync storage first (for cross-tab sync)
    const syncStored = await chromeApi.storage.sync.get('settings');
    if (syncStored.settings) {
      return mergeExtensionSettings(syncStored.settings);
    }

    // Fallback: migrate from local storage
    const localStored = await chromeApi.storage.local.get('settings');
    if (localStored.settings) {
      const migrated = mergeExtensionSettings(localStored.settings);
      // Save to sync for future
      await chromeApi.storage.sync.set({ settings: migrated });
      // Clear local to avoid confusion
      await chromeApi.storage.local.remove('settings');
      return migrated;
    }

    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettingsToSync(settings: ExtensionSettings): Promise<void> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage.sync) {
    return;
  }
  await chromeApi.storage.sync.set({ settings });
}
