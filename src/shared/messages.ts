import type {
  ExtensionRuntimeMessage,
  MessageType,
  SupportedLanguage as ContractLanguage,
} from '../../specs/001-local-writing-assistant/contracts/messages.ts';
import type {
  ConnectionStatus,
  CorrectionResult,
  EmailDraftResult,
  ExtensionSettings,
  SerializedError,
  TransformationResult,
  TranslateResponse,
  ImproveResponse,
  SummarizeTextRequest,
  ExplainTextRequest,
  RewriteTextRequest,
  CustomPromptRequest,
  TranslationSettings,
  AutoCorrectionSettings,
} from './types.ts';
import type {
  SpellCheckRequest,
  SpellSuggestRequest,
  SpellResetRequest,
  GetDictionaryRequest,
  AddDictionaryWordRequest,
  RemoveDictionaryWordRequest,
  GetPageContextRequest,
  SpellCheckResponseData,
  SpellSuggestResponseData,
  SpellResetResponseData,
  DictionaryResponse as SpellDictionaryResponse,
  PageContextResponse as SpellPageContextResponse,
} from './spell/types.ts';

export type { TransformAction, TransformationResult } from './types.ts';
export type { SupportedLanguage } from './types.ts';
export type {
  SummarizeTextRequest,
  ExplainTextRequest,
  RewriteTextRequest,
  CustomPromptRequest,
  GenerateTextResponse,
} from './types.ts';
export type {
  FramePostMessage,
  FrameReadyMessage,
  InsertionResult,
  InsertionSource,
  InsertTextMessage,
} from './insertion/types.ts';

// Re-export contract-defined message types for runtime usage.
export type ExtensionMessage =
  | ExtensionRuntimeMessage
  | SpellCheckRequest
  | SpellSuggestRequest
  | SpellResetRequest
  | GetDictionaryRequest
  | AddDictionaryWordRequest
  | RemoveDictionaryWordRequest
  | GetPageContextRequest
  | SummarizeTextRequest
  | ExplainTextRequest
  | RewriteTextRequest
  | CustomPromptRequest
  | CorrectWordRequest
  | GetTranslationSettingsRequest
  | UpdateTranslationSettingsRequest
  | GetAutoCorrectionSettingsRequest
  | UpdateAutoCorrectionSettingsRequest
  | SetSiteCorrectionDisabledRequest;
export type ExtensionMessageType =
  | MessageType
  | 'SPELL_CHECK'
  | 'SPELL_SUGGEST'
  | 'SPELL_RESET'
  | 'GET_DICTIONARY'
  | 'ADD_DICTIONARY_WORD'
  | 'REMOVE_DICTIONARY_WORD'
  | 'GET_PAGE_CONTEXT'
  | 'SUMMARIZE_TEXT'
  | 'EXPLAIN_TEXT'
  | 'REWRITE_TEXT'
  | 'CUSTOM_PROMPT'
  | 'CORRECT_WORD'
  | 'GET_TRANSLATION_SETTINGS'
  | 'UPDATE_TRANSLATION_SETTINGS'
  | 'GET_AUTO_CORRECTION_SETTINGS'
  | 'UPDATE_AUTO_CORRECTION_SETTINGS'
  | 'SET_SITE_CORRECTION_DISABLED';

export type ExtensionResponse<T> = { ok: true; data: T } | { ok: false; error: SerializedError };

export type PingResponse = ExtensionResponse<{ alive: true }>;
export type CheckConnectionResponse = ExtensionResponse<ConnectionStatus>;
export type CorrectTextResponse = ExtensionResponse<CorrectionResult>;
export type TransformTextResponse = ExtensionResponse<TransformationResult>;
export type TranslateTextResponse = ExtensionResponse<TranslateResponse>;
export type ImproveTextResponse = ExtensionResponse<ImproveResponse>;
export type CancelRequestResponse = ExtensionResponse<{ cancelled: boolean }>;
export type GetSettingsResponse = ExtensionResponse<ExtensionSettings>;
export type UpdateSettingsResponse = ExtensionResponse<ExtensionSettings>;
export type GenerateEmailResponse = ExtensionResponse<EmailDraftResult>;

// Quick Actions Menu response types
export type SummarizeTextResponse = ExtensionResponse<ImproveResponse>;
export type ExplainTextResponse = ExtensionResponse<ImproveResponse>;
export type RewriteTextResponse = ExtensionResponse<ImproveResponse>;
export type CustomPromptResponse = ExtensionResponse<ImproveResponse>;

// Live spelling message types
export type SpellCheckResponse = ExtensionResponse<SpellCheckResponseData>;
export type SpellSuggestResponse = ExtensionResponse<SpellSuggestResponseData>;
export type SpellResetResponse = ExtensionResponse<SpellResetResponseData>;
export type DictionaryResponse = ExtensionResponse<SpellDictionaryResponse>;
export type PageContextResponse = ExtensionResponse<SpellPageContextResponse>;

// Translation settings message types
export interface GetTranslationSettingsRequest {
  type: 'GET_TRANSLATION_SETTINGS';
}

export type GetTranslationSettingsResponse = ExtensionResponse<TranslationSettings>;

export interface UpdateTranslationSettingsRequest {
  type: 'UPDATE_TRANSLATION_SETTINGS';
  settings: Partial<TranslationSettings>;
}

export type UpdateTranslationSettingsResponse = ExtensionResponse<TranslationSettings>;

// Auto-correction settings message types
export interface GetAutoCorrectionSettingsRequest {
  type: 'GET_AUTO_CORRECTION_SETTINGS';
}

export type GetAutoCorrectionSettingsResponse = ExtensionResponse<AutoCorrectionSettings>;

export interface UpdateAutoCorrectionSettingsRequest {
  type: 'UPDATE_AUTO_CORRECTION_SETTINGS';
  settings: Partial<AutoCorrectionSettings>;
}

export type UpdateAutoCorrectionSettingsResponse = ExtensionResponse<AutoCorrectionSettings>;

// Single-word auto-correction request
export interface CorrectWordRequest {
  type: 'CORRECT_WORD';
  requestId: number;
  word: {
    text: string;
    startOffset: number;
    endOffset: number;
    language: string;
    isCapitalized: boolean;
    isAllCaps: boolean;
    contextBefore: string;
    contextAfter: string;
  };
  model?: string;
}

export type CorrectWordResponse = ExtensionResponse<{
  correctedText: string;
  changed: boolean;
  confidence: number;
  model: string;
  durationMs: number;
}>;

// Site correction control
export interface SetSiteCorrectionDisabledRequest {
  type: 'SET_SITE_CORRECTION_DISABLED';
  hostname: string;
  disabled: boolean;
}

export type SetSiteCorrectionDisabledResponse = ExtensionResponse<{ success: boolean }>;

/**
 * Internal control message (not part of the inference contract): asks the
 * background worker to open the extension action popup so the email composer
 * keeps targeting the page tab that requested it. Content scripts cannot open
 * extension pages directly because the page origin blocks the navigation.
 */
export const OPEN_EMAIL_COMPOSER_TYPE = 'OPEN_EMAIL_COMPOSER';
export interface OpenEmailComposerMessage {
  type: typeof OPEN_EMAIL_COMPOSER_TYPE;
}
export type OpenEmailComposerResponse = ExtensionResponse<{ opened: boolean }>;

export function isOpenEmailComposerMessage(value: unknown): value is OpenEmailComposerMessage {
  return (
    isRecord(value) && value['type'] === OPEN_EMAIL_COMPOSER_TYPE && Object.keys(value).length === 1
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SUPPORTED_LANGUAGES = new Set(['auto', 'en', 'fr']);
const TRANSFORM_ACTIONS = new Set(['make_formal', 'make_concise', 'continue_writing', 'expand']);
const REWRITE_VARIANTS = new Set([
  'improve_clarity',
  'fix_grammar',
  'make_professional',
  'shorten',
  'expand',
]);
const EMAIL_TONES = new Set(['professional', 'friendly', 'concise']);
const SPELL_LANGUAGES = new Set(['en', 'fr']);
const SPELL_FALLBACK_LANGUAGES = new Set(['auto', 'en', 'fr']);

function isValidSpellLanguage(value: unknown): value is 'en' | 'fr' {
  return typeof value === 'string' && SPELL_LANGUAGES.has(value);
}

function isValidSpellFallbackLanguage(value: unknown): value is 'auto' | 'en' | 'fr' {
  return typeof value === 'string' && SPELL_FALLBACK_LANGUAGES.has(value);
}

function isSupportedLanguage(value: unknown): value is ContractLanguage {
  return typeof value === 'string' && SUPPORTED_LANGUAGES.has(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isValidRequestId(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function hasValidCommonFields(value: Record<string, unknown>): boolean {
  return (
    isValidRequestId(value['requestId']) &&
    typeof value['text'] === 'string' &&
    isOptionalString(value['model'])
  );
}

function isValidLanguage(value: unknown): value is 'en' | 'fr' {
  return value === 'en' || value === 'fr';
}

/**
 * Runtime validation for messages received from `chrome.runtime.sendMessage`.
 * Message shapes mirror `contracts/messages.ts` exactly.
 */
export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (!isRecord(value) || typeof value['type'] !== 'string') {
    return false;
  }

  const type = value['type'];
  switch (type) {
    case 'PING':
    case 'GET_SETTINGS':
      return true;

    case 'CHECK_CONNECTION':
      return isOptionalString(value['endpoint']) && isOptionalString(value['model']);

    case 'CORRECT_TEXT':
      return (
        hasValidCommonFields(value) &&
        (value['language'] === undefined || isSupportedLanguage(value['language']))
      );

    case 'CORRECT_WORD': {
      const word = value['word'];
      return (
        isValidRequestId(value['requestId']) &&
        isOptionalString(value['model']) &&
        isRecord(word) &&
        typeof word['text'] === 'string' &&
        typeof word['language'] === 'string' &&
        typeof word['isCapitalized'] === 'boolean' &&
        typeof word['isAllCaps'] === 'boolean'
      );
    }

    case 'TRANSFORM_TEXT':
      return (
        hasValidCommonFields(value) &&
        typeof value['action'] === 'string' &&
        TRANSFORM_ACTIONS.has(value['action']) &&
        (value['language'] === undefined || isSupportedLanguage(value['language']))
      );

    case 'ABORT_REQUEST':
    case 'CANCEL_REQUEST':
      return isValidRequestId(value['requestId']);

    case 'UPDATE_SETTINGS':
      return isRecord(value['settings']);

    case 'GENERATE_EMAIL':
      return (
        isValidRequestId(value['requestId']) &&
        typeof value['notes'] === 'string' &&
        typeof value['tone'] === 'string' &&
        EMAIL_TONES.has(value['tone']) &&
        (value['language'] === undefined || isSupportedLanguage(value['language']))
      );

    case 'TRANSLATE_TEXT':
      return (
        hasValidCommonFields(value) &&
        isValidLanguage(value['sourceLanguage']) &&
        isValidLanguage(value['targetLanguage']) &&
        value['sourceLanguage'] !== value['targetLanguage']
      );

    case 'IMPROVE_TEXT':
      return hasValidCommonFields(value) && isValidLanguage(value['language']);

    case 'SUMMARIZE_TEXT':
    case 'EXPLAIN_TEXT':
      return hasValidCommonFields(value);

    case 'REWRITE_TEXT':
      return (
        hasValidCommonFields(value) &&
        typeof value['variant'] === 'string' &&
        REWRITE_VARIANTS.has(value['variant'])
      );

    case 'CUSTOM_PROMPT':
      return (
        isValidRequestId(value['requestId']) &&
        typeof value['instruction'] === 'string' &&
        value['instruction'].length > 0 &&
        value['instruction'].length <= 2000 &&
        (value['contextText'] === undefined || typeof value['contextText'] === 'string')
      );

    case 'INSERT_EMAIL_DRAFT':
      return typeof value['subject'] === 'string' && typeof value['body'] === 'string';

    // Live spelling messages
    case 'SPELL_CHECK':
      return (
        isValidRequestId(value['requestId']) &&
        typeof value['fieldKey'] === 'string' &&
        value['fieldKey'].length <= 128 &&
        typeof value['text'] === 'string' &&
        value['text'].length <= 200_000 &&
        typeof value['caretOffset'] === 'number' &&
        value['caretOffset'] >= 0 &&
        isValidSpellFallbackLanguage(value['defaultLanguage'])
      );

    case 'SPELL_SUGGEST':
      return (
        isValidRequestId(value['requestId']) &&
        typeof value['word'] === 'string' &&
        value['word'].length <= 64 &&
        isValidSpellLanguage(value['language'])
      );

    case 'SPELL_RESET':
      return typeof value['fieldKey'] === 'string' && value['fieldKey'].length <= 128;

    case 'GET_DICTIONARY':
      return Object.keys(value).length === 1; // only 'type'

    case 'ADD_DICTIONARY_WORD':
    case 'REMOVE_DICTIONARY_WORD':
      return (
        Object.keys(value).length === 2 && // type + word
        typeof value['word'] === 'string' &&
        value['word'].length > 0 &&
        value['word'].length <= 64
      );

    case 'GET_PAGE_CONTEXT':
      return Object.keys(value).length === 1; // only 'type'

    case 'GET_TRANSLATION_SETTINGS':
      return Object.keys(value).length === 1; // only 'type'

    case 'UPDATE_TRANSLATION_SETTINGS':
      return isRecord(value['settings']);

    case 'GET_AUTO_CORRECTION_SETTINGS':
      return Object.keys(value).length === 1; // only 'type'

    case 'UPDATE_AUTO_CORRECTION_SETTINGS':
      return isRecord(value['settings']);

    case 'SET_SITE_CORRECTION_DISABLED':
      return (
        typeof value['hostname'] === 'string' &&
        value['hostname'].length > 0 &&
        typeof value['disabled'] === 'boolean'
      );

    default:
      return false;
  }
}
