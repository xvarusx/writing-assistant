/**
 * Canonical v2 settings schema: defaults and per-field validators.
 *
 * Pure module: no `chrome.*`, no I/O. The background store is the only layer
 * that reads or writes storage; this module only normalizes values.
 */

import { sanitizeExcludedDomains } from '../domains.ts';
import { isValidLanguageCode } from '../languages.ts';
import type {
  AutoCorrectionSettings,
  CorrectionMode,
  ExtensionSettings,
  LanguageCode,
  ModelProvider,
  RewriteOptionId,
  SavedPromptTemplate,
  SupportedLanguage,
  TranslationSettings,
} from '../types.ts';

export const SETTINGS_SCHEMA_VERSION = 2;

export const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';
export const DEFAULT_MODEL_ENDPOINTS: Record<ModelProvider, string> = {
  ollama: DEFAULT_OLLAMA_ENDPOINT,
  vllm: 'http://127.0.0.1:8000/v1',
  'lm-studio': 'http://127.0.0.1:1234/v1',
  'llama.cpp': 'http://127.0.0.1:8080/v1',
};

export function isValidModelProvider(value: unknown): value is ModelProvider {
  return value === 'ollama' || value === 'vllm' || value === 'lm-studio' || value === 'llama.cpp';
}
export const DEFAULT_MODEL = 'qwen3:4b';
export const DEFAULT_TRANSLATION_MODEL = 'translategemma:4b';
export const DEFAULT_NUM_CTX = 4096;
export const DEFAULT_TEMPERATURE = 0.1;
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_KEEP_ALIVE = '5m';
export const DEFAULT_DEBOUNCE_MS = 1500;
export const DEFAULT_MIN_TEXT_LENGTH = 20;

export const SUPPORTED_LANGUAGE_CODES: readonly LanguageCode[] = [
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

export const DEFAULT_TRANSLATION_SETTINGS: TranslationSettings = {
  sourceLanguage: 'auto',
  targetLanguage: 'en',
  recentlyUsedTargets: [],
  perSiteOverrides: {},
  showDetectedLanguage: true,
};

const DEFAULT_PER_LANGUAGE_ENABLED = Object.fromEntries(
  SUPPORTED_LANGUAGE_CODES.map((code) => [code, true]),
) as Record<LanguageCode, boolean>;

export const DEFAULT_AUTO_CORRECTION_SETTINGS: AutoCorrectionSettings = {
  enabled: false,
  ignoreList: [],
  perSiteDisabled: {},
  perLanguageEnabled: DEFAULT_PER_LANGUAGE_ENABLED,
  showHighlight: true,
  highlightDurationMs: 1000,
};

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  ollamaEndpoint: DEFAULT_OLLAMA_ENDPOINT,
  modelProvider: 'ollama',
  model: DEFAULT_MODEL,
  translationModel: DEFAULT_TRANSLATION_MODEL,
  defaultLanguage: 'auto',
  supportedLanguages: SUPPORTED_LANGUAGE_CODES,
  correctionMode: 'suggestion',
  debounceMs: DEFAULT_DEBOUNCE_MS,
  minTextLength: DEFAULT_MIN_TEXT_LENGTH,
  autoCorrectEnabled: false,
  suggestionsEnabled: true,
  excludedDomains: [],
  excludedSelectors: [],
  keepAlive: DEFAULT_KEEP_ALIVE,
  numCtx: DEFAULT_NUM_CTX,
  temperature: DEFAULT_TEMPERATURE,
  requestTimeoutMs: DEFAULT_TIMEOUT_MS,
  liveSpellingEnabled: true,
  liveSpellingSiteOverrides: {},
  webmailInsertionEnabled: true,
  webmailInsertionFallbackNotify: true,
  translationSettings: DEFAULT_TRANSLATION_SETTINGS,
  autoCorrectionSettings: DEFAULT_AUTO_CORRECTION_SETTINGS,
  customPromptTemplates: [],
  lastRewriteOption: 'improve_clarity',
  schemaVersion: SETTINGS_SCHEMA_VERSION,
};

const DEBOUNCE_RANGE = { min: 0, max: 10_000 } as const;
const MIN_TEXT_LENGTH_RANGE = { min: 1, max: 500 } as const;
const NUM_CTX_RANGE = { min: 512, max: 8_192 } as const;
const TEMPERATURE_RANGE = { min: 0, max: 2 } as const;
const TIMEOUT_RANGE = { min: 1_000, max: 120_000 } as const;
const MAX_PROMPT_TEMPLATES = 50;
const MAX_IGNORE_LIST = 500;
const REWRITE_OPTIONS: readonly RewriteOptionId[] = [
  'improve_clarity',
  'fix_grammar',
  'make_professional',
  'shorten',
  'expand',
];

export function isValidSupportedLanguage(value: unknown): value is SupportedLanguage {
  return typeof value === 'string' && (value === 'auto' || isValidLanguageCode(value));
}

export function isValidCorrectionMode(value: unknown): value is CorrectionMode {
  return value === 'suggestion' || value === 'automatic';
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

/**
 * Only the local Ollama endpoint is trusted. Invalid or remote URLs fall back
 * to the default instead of silently sending text to a third party.
 */
export function sanitizeEndpoint(value: unknown, fallback = DEFAULT_OLLAMA_ENDPOINT): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const trimmed = value.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:') {
      return fallback;
    }
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      return fallback;
    }
    return trimmed.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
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

function sanitizeStringArray(value: unknown, fallback: readonly string[]): string[] {
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
    return value;
  }
  return [...fallback];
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
    .slice(0, MAX_PROMPT_TEMPLATES);
}

function sanitizeRewriteOption(value: unknown): RewriteOptionId {
  if (typeof value === 'string' && REWRITE_OPTIONS.includes(value as RewriteOptionId)) {
    return value as RewriteOptionId;
  }
  return DEFAULT_SETTINGS.lastRewriteOption;
}

function sanitizePerLanguageEnabled(value: unknown): Record<LanguageCode, boolean> {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const result = {} as Record<LanguageCode, boolean>;
  for (const code of SUPPORTED_LANGUAGE_CODES) {
    result[code] = typeof raw[code] === 'boolean' ? raw[code] : true;
  }
  return result;
}

export function sanitizeTranslationSettings(value: unknown): TranslationSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ...DEFAULT_TRANSLATION_SETTINGS };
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
      : [...DEFAULT_TRANSLATION_SETTINGS.recentlyUsedTargets],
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
        if (normalizedKey && typeof val === 'string' && isValidLanguageCode(val)) {
          result[normalizedKey] = val;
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

export function sanitizeAutoCorrectionSettings(value: unknown): AutoCorrectionSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ...DEFAULT_AUTO_CORRECTION_SETTINGS };
  }
  const r = value as Record<string, unknown>;
  return {
    enabled: sanitizeBoolean(r.enabled, DEFAULT_AUTO_CORRECTION_SETTINGS.enabled),
    ignoreList: Array.isArray(r.ignoreList)
      ? r.ignoreList
          .filter((v): v is string => typeof v === 'string')
          .map((v) => v.toLowerCase())
          .slice(0, MAX_IGNORE_LIST)
      : [...DEFAULT_AUTO_CORRECTION_SETTINGS.ignoreList],
    perSiteDisabled: sanitizeSiteOverrides(r.perSiteDisabled),
    perLanguageEnabled: sanitizePerLanguageEnabled(r.perLanguageEnabled),
    showHighlight: sanitizeBoolean(r.showHighlight, DEFAULT_AUTO_CORRECTION_SETTINGS.showHighlight),
    highlightDurationMs: sanitizeNumber(
      r.highlightDurationMs,
      DEFAULT_AUTO_CORRECTION_SETTINGS.highlightDurationMs,
      { min: 500, max: 3000 },
    ),
  };
}

/** Validate an arbitrary stored value into a complete, schema-v2 snapshot. */
export function sanitizeSettings(value: unknown): ExtensionSettings {
  const r = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const modelProvider = isValidModelProvider(r.modelProvider) ? r.modelProvider : 'ollama';
  return {
    enabled: sanitizeBoolean(r.enabled, DEFAULT_SETTINGS.enabled),
    ollamaEndpoint: sanitizeEndpoint(r.ollamaEndpoint, DEFAULT_MODEL_ENDPOINTS[modelProvider]),
    modelProvider,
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
      (n) => Math.round(n * 10) / 10,
    ),
    requestTimeoutMs: sanitizeNumber(
      r.requestTimeoutMs,
      DEFAULT_SETTINGS.requestTimeoutMs,
      TIMEOUT_RANGE,
    ),
    liveSpellingEnabled: sanitizeBoolean(
      r.liveSpellingEnabled,
      DEFAULT_SETTINGS.liveSpellingEnabled,
    ),
    liveSpellingSiteOverrides: sanitizeSiteOverrides(r.liveSpellingSiteOverrides),
    webmailInsertionEnabled: sanitizeBoolean(
      r.webmailInsertionEnabled,
      DEFAULT_SETTINGS.webmailInsertionEnabled,
    ),
    webmailInsertionFallbackNotify: sanitizeBoolean(
      r.webmailInsertionFallbackNotify,
      DEFAULT_SETTINGS.webmailInsertionFallbackNotify,
    ),
    translationSettings: sanitizeTranslationSettings(r.translationSettings),
    autoCorrectionSettings: sanitizeAutoCorrectionSettings(r.autoCorrectionSettings),
    customPromptTemplates: sanitizePromptTemplates(r.customPromptTemplates),
    lastRewriteOption: sanitizeRewriteOption(r.lastRewriteOption),
    schemaVersion: SETTINGS_SCHEMA_VERSION,
  };
}
