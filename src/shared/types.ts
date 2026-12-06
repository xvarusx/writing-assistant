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

export type SupportedLanguage = 'auto' | LanguageCode;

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
  | 'INVALID_MESSAGE'
  | 'DOMAIN_EXCLUDED'
  | 'STREAMING_CANCELLED'
  | 'LANGUAGE_DETECTION_FAILED'
  | 'TEMPLATE_STORAGE_FAILED';

export interface SerializedError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  status?: number;
}

/**
 * Translation language settings, persisted in chrome.storage.sync
 */
export interface TranslationSettings {
  /** Source language: specific language code or 'auto' for auto-detection */
  sourceLanguage: SupportedLanguage;

  /** Target language: specific language code (never 'auto') */
  targetLanguage: LanguageCode;

  /** Recently used target languages (for quick access in UI), max 5 */
  recentlyUsedTargets: LanguageCode[];

  /** Per-site target language overrides (normalized lowercase hostname -> language code) */
  perSiteOverrides: Record<string, LanguageCode>;

  /** Whether to show detected source language in result popover (when auto) */
  showDetectedLanguage: boolean;
}

/**
 * Automatic correction settings, persisted in chrome.storage.sync
 */
export interface AutoCorrectionSettings {
  /** Master enable switch (off by default) */
  enabled: boolean;

  /** Words that should never be auto-corrected (user-added, lowercase, max 500) */
  ignoreList: string[];

  /** Per-site disable list (normalized lowercase hostname -> boolean) */
  perSiteDisabled: Record<string, boolean>;

  /** Per-language enablement (default: true for all supported languages) */
  perLanguageEnabled: Record<LanguageCode, boolean>;

  /** Whether to show highlight animation on corrected words */
  showHighlight: boolean;

  /** Highlight fade duration in ms (default: 1000, range: 500-3000) */
  highlightDurationMs: number;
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
  supportedLanguages: ReadonlyArray<LanguageCode>;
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
  // Live spelling settings
  liveSpellingEnabled: boolean;
  liveSpellingSiteOverrides: Record<string, boolean>;
  // Webmail insertion settings
  webmailInsertionEnabled: boolean;
  webmailInsertionFallbackNotify: boolean;
  // Translation settings
  translationSettings: TranslationSettings;
  // Auto-correction settings
  autoCorrectionSettings: AutoCorrectionSettings;
}

export type {
  CaretPosition,
  EditorInfo,
  InsertionMethod,
  InsertionMethodChainResult,
  InsertionMethodContext,
  InsertionMethodResult,
  InsertionMethodType,
  InsertionResult,
  InsertionSource,
  PlatformName,
  SelectionRange,
  WebmailPlatform,
} from './insertion/types.ts';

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
  sourceLanguage: SupportedLanguage;
  targetLanguage: LanguageCode;
  model?: string;
  signal?: AbortSignal;
}

export interface ImprovementInput {
  requestId: number;
  text: string;
  language: LanguageCode;
  model?: string;
  signal?: AbortSignal;
}

export interface TranslateResponse {
  requestId: number;
  originalText: string;
  translatedText: string;
  sourceLanguage: SupportedLanguage; // Can be 'auto' if auto-detect was used
  targetLanguage: LanguageCode;
  detectedSourceLanguage?: LanguageCode; // The actually detected language when source was 'auto'
  model: string;
  durationMs?: number;
}

export interface ImproveResponse {
  requestId: number;
  originalText: string;
  improvedText: string;
  language: LanguageCode;
  model: string;
  durationMs?: number;
}

/**
 * Quick Actions Menu types
 */

export type RewriteOptionId =
  'improve_clarity' | 'fix_grammar' | 'make_professional' | 'shorten' | 'expand';

export interface SavedPromptTemplate {
  id: string;
  name: string;
  instruction: string;
  createdAt: number;
}

export interface ExtensionSettings {
  enabled: boolean;
  ollamaEndpoint: string;
  model: string;
  translationModel: string;
  defaultLanguage: SupportedLanguage;
  supportedLanguages: ReadonlyArray<LanguageCode>;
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
  // Live spelling settings
  liveSpellingEnabled: boolean;
  liveSpellingSiteOverrides: Record<string, boolean>;
  // Webmail insertion settings
  webmailInsertionEnabled: boolean;
  webmailInsertionFallbackNotify: boolean;
  // Translation settings
  translationSettings: TranslationSettings;
  // Auto-correction settings
  autoCorrectionSettings: AutoCorrectionSettings;
  // Quick Actions Menu settings
  customPromptTemplates: SavedPromptTemplate[];
  lastRewriteOption: RewriteOptionId;
}

// Message types for Quick Actions Menu
export type ActionRequestType =
  | 'SUMMARIZE_TEXT'
  | 'EXPLAIN_TEXT'
  | 'REWRITE_TEXT'
  | 'CUSTOM_PROMPT'
  | 'TRANSLATE_TEXT'
  | 'IMPROVE_TEXT'
  | 'CANCEL_REQUEST';

export interface SummarizeTextRequest {
  type: 'SUMMARIZE_TEXT';
  requestId: number;
  text: string;
}

export interface ExplainTextRequest {
  type: 'EXPLAIN_TEXT';
  requestId: number;
  text: string;
}

export interface RewriteTextRequest {
  type: 'REWRITE_TEXT';
  requestId: number;
  text: string;
  variant: RewriteOptionId;
}

export interface CustomPromptRequest {
  type: 'CUSTOM_PROMPT';
  requestId: number;
  instruction: string;
  contextText?: string;
}

export interface GenerateTextResponse {
  type: 'GENERATE_TEXT_RESPONSE';
  requestId: number;
  chunk?: string;
  text?: string;
  error?: SerializedError;
  done: boolean;
}

export type AnyActionRequest =
  | SummarizeTextRequest
  | ExplainTextRequest
  | RewriteTextRequest
  | CustomPromptRequest
  | {
      type: 'TRANSLATE_TEXT';
      requestId: number;
      text: string;
      sourceLanguage: SupportedLanguage;
      targetLanguage: LanguageCode;
    }
  | { type: 'IMPROVE_TEXT'; requestId: number; text: string; language: LanguageCode }
  | { type: 'CANCEL_REQUEST'; requestId: number };

/**
 * Quick Actions Menu types
 */

export interface ActionContext {
  sourceText: string;
  sourceField: HTMLElement | null;
  fieldIsEditable: boolean;
  hasSelection: boolean;
  truncated: boolean;
  selectedLanguage?: LanguageCode;
  rewriteVariant?: RewriteOptionId;
  customInstruction?: string;
}

export interface ResultError {
  code:
    | 'STREAMING_CANCELLED'
    | 'LANGUAGE_DETECTION_FAILED'
    | 'CONNECTION_FAILED'
    | 'MODEL_NOT_FOUND'
    | 'TIMEOUT'
    | 'HTTP_ERROR';
  message: string;
  retryable: boolean;
  manualLanguageSelector?: boolean;
}
