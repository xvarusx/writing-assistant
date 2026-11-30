export type SupportedLanguage = 'auto' | 'en' | 'fr';

export type CorrectionMode = 'suggestion' | 'automatic';

export type ErrorCode =
  | 'INVALID_ENDPOINT'
  | 'INVALID_INPUT'
  | 'CONNECTION_FAILED'
  | 'ORIGIN_FORBIDDEN'
  | 'MODEL_NOT_FOUND'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'INVALID_MESSAGE';

export interface SerializedError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  status?: number;
}

export interface OllamaClientConfig {
  endpoint: string;
  model: string;
  temperature: number;
  numCtx: number;
  timeoutMs: number;
  keepAlive: string | number;
  disableThinking: boolean;
}

export interface ExtensionSettings {
  enabled: boolean;
  ollamaEndpoint: string;
  model: string;
  translationModel: string;
  defaultLanguage: SupportedLanguage;
  supportedLanguages: ReadonlyArray<'en' | 'fr'>;
  correctionMode: CorrectionMode;
  debounceMs: number;
  minTextLength: number;
  autoCorrectEnabled: boolean;
  suggestionsEnabled: boolean;
  excludedDomains: string[];
  excludedSelectors: string[];
  keepAlive: string;
  numCtx: number;
  temperature: number;
  requestTimeoutMs: number;
}

export interface OllamaModelInfo {
  name: string;
  model: string;
  size: number;
  parameterSize?: string;
  quantizationLevel?: string;
}

export interface ConnectionStatus {
  connected: boolean;
  endpoint: string;
  availableModels: OllamaModelInfo[];
  hasConfiguredModel: boolean;
  error?: SerializedError;
}

export interface CorrectionInput {
  text: string;
  language?: SupportedLanguage;
  requestId?: number;
  model?: string;
  signal?: AbortSignal;
}

/**
 * Transient state captured by the content script when an editable field is observed.
 * See data-model.md § WritingContext.
 */
export interface WritingContext {
  fieldId: string;
  fieldType: 'input' | 'textarea' | 'contenteditable';
  textSnapshot: string;
  selectionStart: number;
  selectionEnd: number;
  requestId: number;
  timestamp: number;
}

/**
 * Proposed correction returned by local inference.
 * See data-model.md § CorrectionSuggestion.
 */
export interface CorrectionSuggestion {
  requestId: number;
  originalText: string;
  correctedText: string;
  hasCorrections: boolean;
  explanation?: string;
  confidence?: number;
  targetRange?: {
    start: number;
    end: number;
  };
}

export interface TransformationResult {
  requestId: number;
  originalText: string;
  transformedText: string;
  action: TransformAction;
  model?: string;
  durationMs?: number;
  error?: {
    code: string;
    message: string;
  };
}

export type TransformAction = 'make_formal' | 'make_concise' | 'continue_writing' | 'expand';

export type EmailTone = 'professional' | 'friendly' | 'concise';

export interface EmailDraftResult {
  requestId: number;
  subject: string;
  body: string;
  error?: {
    code: string;
    message: string;
  };
}

export interface CorrectionResult {
  originalText: string;
  correctedText: string;
  changed: boolean;
  model: string;
  requestId?: number;
  durationMs?: number;
}

export interface TranslationInput {
  requestId: number;
  text: string;
  sourceLanguage: 'en' | 'fr';
  targetLanguage: 'en' | 'fr';
  model?: string;
  signal?: AbortSignal;
}

export interface ImprovementInput {
  requestId: number;
  text: string;
  language: 'en' | 'fr';
  model?: string;
  signal?: AbortSignal;
}

export interface TranslateResponse {
  requestId: number;
  originalText: string;
  translatedText: string;
  sourceLanguage: 'en' | 'fr';
  targetLanguage: 'en' | 'fr';
  model: string;
  durationMs?: number;
}

export interface ImproveResponse {
  requestId: number;
  originalText: string;
  improvedText: string;
  language: 'en' | 'fr';
  model: string;
  durationMs?: number;
}
