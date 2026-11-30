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
} from './types.ts';

export type { TransformAction, TransformationResult } from './types.ts';
export type { SupportedLanguage } from './types.ts';

// Re-export contract-defined message types for runtime usage.
export type ExtensionMessage = ExtensionRuntimeMessage;
export type ExtensionMessageType = MessageType;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SUPPORTED_LANGUAGES = new Set(['auto', 'en', 'fr']);
const TRANSFORM_ACTIONS = new Set(['make_formal', 'make_concise', 'continue_writing', 'expand']);
const EMAIL_TONES = new Set(['professional', 'friendly', 'concise']);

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
      return (
        hasValidCommonFields(value) &&
        isValidLanguage(value['language'])
      );

    case 'INSERT_EMAIL_DRAFT':
      return typeof value['subject'] === 'string' && typeof value['body'] === 'string';

    default:
      return false;
  }
}
