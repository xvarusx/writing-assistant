import { DEFAULT_SETTINGS } from './default.ts';
import type { ExtensionSettings, SupportedLanguage, CorrectionMode } from './types.ts';

export function getChromeApi(): typeof chrome | undefined {
  return (globalThis as { chrome?: typeof chrome }).chrome;
}

function isValidSupportedLanguage(value: unknown): value is SupportedLanguage {
  return value === 'auto' || value === 'en' || value === 'fr';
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

function sanitizeNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function mergeExtensionSettings(raw: unknown): ExtensionSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return DEFAULT_SETTINGS;
  }
  const r = raw as Record<string, unknown>;
  return {
    enabled: sanitizeBoolean(r.enabled, DEFAULT_SETTINGS.enabled),
    ollamaEndpoint: typeof r.ollamaEndpoint === 'string' ? r.ollamaEndpoint : DEFAULT_SETTINGS.ollamaEndpoint,
    model: typeof r.model === 'string' ? r.model : DEFAULT_SETTINGS.model,
    translationModel: typeof r.translationModel === 'string' ? r.translationModel : DEFAULT_SETTINGS.translationModel,
    defaultLanguage: isValidSupportedLanguage(r.defaultLanguage) ? r.defaultLanguage : DEFAULT_SETTINGS.defaultLanguage,
    supportedLanguages: sanitizeStringArray(r.supportedLanguages, ['en', 'fr']) as ExtensionSettings['supportedLanguages'],
    correctionMode: isValidCorrectionMode(r.correctionMode) ? r.correctionMode : DEFAULT_SETTINGS.correctionMode,
    debounceMs: sanitizeNumber(r.debounceMs, DEFAULT_SETTINGS.debounceMs),
    minTextLength: sanitizeNumber(r.minTextLength, DEFAULT_SETTINGS.minTextLength),
    autoCorrectEnabled: sanitizeBoolean(r.autoCorrectEnabled, DEFAULT_SETTINGS.autoCorrectEnabled),
    suggestionsEnabled: sanitizeBoolean(r.suggestionsEnabled, DEFAULT_SETTINGS.suggestionsEnabled),
    excludedDomains: sanitizeStringArray(r.excludedDomains, DEFAULT_SETTINGS.excludedDomains),
    excludedSelectors: sanitizeStringArray(r.excludedSelectors, DEFAULT_SETTINGS.excludedSelectors),
    keepAlive: typeof r.keepAlive === 'string' ? r.keepAlive : DEFAULT_SETTINGS.keepAlive,
    numCtx: sanitizeNumber(r.numCtx, DEFAULT_SETTINGS.numCtx),
    temperature: sanitizeNumber(r.temperature, DEFAULT_SETTINGS.temperature),
    requestTimeoutMs: sanitizeNumber(r.requestTimeoutMs, DEFAULT_SETTINGS.requestTimeoutMs),
  };
}

export async function loadSettingsFromStorage(): Promise<ExtensionSettings> {
  const chromeApi = getChromeApi();
  if (!chromeApi) {
    return DEFAULT_SETTINGS;
  }

  try {
    const stored = await chromeApi.storage.local.get('settings');
    return mergeExtensionSettings(stored['settings']);
  } catch {
    return DEFAULT_SETTINGS;
  }
}
