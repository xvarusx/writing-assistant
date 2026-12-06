/**
 * Shared spell-checking types.
 * Mirrors contracts/spell-messages.ts for runtime use.
 */

export type SpellingLanguage = 'en' | 'fr';
export type SpellingDetectedLanguage = SpellingLanguage | 'unknown';
export type SpellingFallbackLanguage = SpellingLanguage | 'auto';

export const SPELL_CHECK_MAX_TEXT_LENGTH = 200_000;
export const SPELL_MAX_WORD_LENGTH = 64;
export const SPELL_MAX_FIELD_KEY_LENGTH = 128;
export const SPELL_MAX_SUGGESTIONS = 5;
export const SPELL_DEBOUNCE_MS = 800;

export interface SpellCheckedWord {
  /** Absolute offset in the shared field-text model. */
  start: number;
  /** Exclusive absolute offset. */
  end: number;
  /** Original spelling as it appears in the field. */
  word: string;
  /** Lowercased comparison form used for ignore/dictionary matching. */
  normalized: string;
  /** Dictionary used for this word. Never the other language. */
  language: SpellingLanguage;
}

export interface SpellParagraphResult {
  id: string;
  start: number;
  end: number;
  language: SpellingDetectedLanguage;
  words: SpellCheckedWord[];
}

export interface SpellCheckRequest {
  type: 'SPELL_CHECK';
  requestId: number;
  fieldKey: string;
  text: string;
  caretOffset: number;
  defaultLanguage: SpellingFallbackLanguage;
}

export interface SpellCheckResponse {
  requestId: number;
  fieldKey: string;
  available: boolean;
  dominantLanguage: SpellingDetectedLanguage;
  paragraphs: SpellParagraphResult[];
  error?: string;
}

export interface SpellSuggestRequest {
  type: 'SPELL_SUGGEST';
  requestId: number;
  word: string;
  language: SpellingLanguage;
}

export interface SpellSuggestResponse {
  requestId: number;
  word: string;
  suggestions: string[];
}

export interface SpellResetRequest {
  type: 'SPELL_RESET';
  fieldKey: string;
}

export interface SpellResetResponse {
  cleared: boolean;
}

export interface GetDictionaryRequest {
  type: 'GET_DICTIONARY';
}

export interface AddDictionaryWordRequest {
  type: 'ADD_DICTIONARY_WORD';
  word: string;
}

export interface RemoveDictionaryWordRequest {
  type: 'REMOVE_DICTIONARY_WORD';
  word: string;
}

export interface DictionaryResponse {
  words: string[];
}

export interface GetPageContextRequest {
  type: 'GET_PAGE_CONTEXT';
}

export interface PageContextResponse {
  hostname: string;
  href: string;
  eligible: boolean;
  /** True when the hostname is in the user's excluded-domain list. */
  excluded?: boolean;
}

// Response data types (without ok/error wrapper) for use in ExtensionResponse
export interface SpellCheckResponseData {
  requestId: number;
  fieldKey: string;
  available: boolean;
  dominantLanguage: SpellingDetectedLanguage;
  paragraphs: SpellParagraphResult[];
  error?: string;
}

export interface SpellSuggestResponseData {
  requestId: number;
  word: string;
  suggestions: string[];
}

export interface SpellResetResponseData {
  cleared: boolean;
}

export type LiveSpellingRequest =
  | SpellCheckRequest
  | SpellSuggestRequest
  | SpellResetRequest
  | GetDictionaryRequest
  | AddDictionaryWordRequest
  | RemoveDictionaryWordRequest;

export type LiveSpellingResponse =
  | SpellCheckResponse
  | SpellSuggestResponse
  | SpellResetResponse
  | DictionaryResponse
  | PageContextResponse;

export interface SpellError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface LiveSpellingResponseEnvelope<T> {
  ok: true;
  data: T;
  error?: never;
}

export interface LiveSpellingErrorEnvelope {
  ok: false;
  error: SpellError;
  data?: never;
}
