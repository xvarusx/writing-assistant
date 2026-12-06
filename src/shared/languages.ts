/**
 * Supported languages (top 20 by global usage)
 */

export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
}

export type LanguageCode =
  | 'en'
  | 'es'
  | 'zh'
  | 'hi'
  | 'fr'
  | 'ar'
  | 'bn'
  | 'pt'
  | 'ru'
  | 'ur'
  | 'id'
  | 'de'
  | 'ja'
  | 'mr'
  | 'te'
  | 'tr'
  | 'ta'
  | 'vi'
  | 'ko'
  | 'it';

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English', direction: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', direction: 'ltr' },
  { code: 'zh', name: 'Chinese', nativeName: '中文', direction: 'ltr' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', direction: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', direction: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', direction: 'rtl' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', direction: 'ltr' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', direction: 'ltr' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', direction: 'ltr' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', direction: 'rtl' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', direction: 'ltr' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', direction: 'ltr' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', direction: 'ltr' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', direction: 'ltr' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', direction: 'ltr' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', direction: 'ltr' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', direction: 'ltr' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', direction: 'ltr' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', direction: 'ltr' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', direction: 'ltr' },
] as const;

export const AUTO_DETECT_LANGUAGE: SupportedLanguage = {
  code: 'auto',
  name: 'Auto-detect',
  nativeName: 'Auto-detect',
  direction: 'ltr',
};

export const ALL_SOURCE_LANGUAGES = [AUTO_DETECT_LANGUAGE, ...SUPPORTED_LANGUAGES] as const;
export const ALL_TARGET_LANGUAGES = SUPPORTED_LANGUAGES;

/**
 * Check if a language code is valid
 */
export function isValidLanguageCode(code: string): code is LanguageCode {
  return SUPPORTED_LANGUAGES.some((lang) => lang.code === code);
}

/**
 * Check if a language code is valid for source (includes 'auto')
 */
export function isValidSourceLanguage(code: string): code is LanguageCode | 'auto' {
  return code === 'auto' || isValidLanguageCode(code);
}

/**
 * Get language by code
 */
export function getLanguage(code: LanguageCode): SupportedLanguage | undefined {
  return SUPPORTED_LANGUAGES.find((lang) => lang.code === code);
}

/**
 * Get language name for display
 */
export function getLanguageName(code: LanguageCode | 'auto'): string {
  if (code === 'auto') return AUTO_DETECT_LANGUAGE.name;
  return getLanguage(code)?.name ?? code;
}

/**
 * Get language native name for display
 */
export function getLanguageNativeName(code: LanguageCode | 'auto'): string {
  if (code === 'auto') return AUTO_DETECT_LANGUAGE.nativeName;
  return getLanguage(code)?.nativeName ?? code;
}

/**
 * Get language direction
 */
export function getLanguageDirection(code: LanguageCode | 'auto'): 'ltr' | 'rtl' {
  if (code === 'auto') return 'ltr';
  return getLanguage(code)?.direction ?? 'ltr';
}
