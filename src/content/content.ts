import { sanitizePersonalDictionary } from '../shared/dictionary.ts';
import { DEFAULT_SETTINGS } from '../shared/default.ts';
import { getChromeApi } from '../lib/runtime.ts';
import type {
  ActionContext,
  ExtensionSettings,
  ResultError,
  RewriteOptionId,
  SavedPromptTemplate,
  SerializedError,
  LanguageCode,
  SupportedLanguage,
} from '../shared/types.ts';
import { isValidLanguageCode } from '../shared/languages.ts';
import { WritingCorrectionEngine } from './correction-engine.ts';
import {
  resolveEditableFieldFromTarget,
  isEligibleField,
  isDomainExcluded,
  type EditableFieldElement,
} from './field-detector.ts';
import { readFieldText, replaceFieldRange } from './field-text.ts';
import { captureSelection } from './cursor-manager.ts';
import { SuggestionUI } from './suggestion-ui.tsx';
import { SuggestionIconRenderer } from './icon-renderer.ts';
import { detectLanguage } from './language-detector.ts';
import { nextRequestId } from '../shared/request-id.ts';
import {
  OPEN_EMAIL_COMPOSER_TYPE,
  type CancelRequestResponse,
  type CustomPromptResponse,
  type DictionaryResponse,
  type ExplainTextResponse,
  type GetSettingsResponse,
  type ImproveTextResponse,
  type OpenEmailComposerResponse,
  type RewriteTextResponse,
  type SummarizeTextResponse,
  type TranslateTextResponse,
  type UpdateSettingsResponse,
} from '../shared/messages.ts';
import { initLiveSpelling } from './live-spelling/index.ts';
import { initInsertionRuntime } from './insertion-runtime.ts';
import { resolveTranslationRequest } from '../shared/translation.ts';

/**
 * Maximum amount of text the suggestion panel will process in one request.
 * Longer fields must be partially selected by the user.
 */
const MAX_SUGGESTION_TEXT_LENGTH = 5000;

function toEngineConfig(settings: ExtensionSettings, personalDictionary: readonly string[]) {
  return {
    enabled: settings.enabled,
    mode: settings.autoCorrectionSettings.enabled ? ('automatic' as const) : ('suggestion' as const),
    language: 'auto' as SupportedLanguage,
    model: settings.model,
    debounceMs: settings.debounceMs,
    minTextLength: settings.minTextLength,
    excludedDomains: settings.excludedDomains,
    excludedSelectors: settings.excludedSelectors,
    personalDictionary,
    // Auto-correction settings
    autoCorrectEnabled: settings.autoCorrectionSettings.enabled,
    autoCorrectDebounceMs: 50,
    autoCorrectMinWordLength: 2,
    autoCorrectMaxWordLength: 50,
    autoCorrectLanguage: 'auto',
    autoCorrectIgnoreList: settings.autoCorrectionSettings.ignoreList,
    autoCorrectPerLanguageEnabled: settings.autoCorrectionSettings.perLanguageEnabled,
    autoCorrectPerSiteDisabled: settings.autoCorrectionSettings.perSiteDisabled,
    autoCorrectShowHighlight: settings.autoCorrectionSettings.showHighlight,
    highlightDurationMs: settings.autoCorrectionSettings.highlightDurationMs,
  };
}

/**
 * Content-layer read of the persisted settings. Settings are owned by the
 * background store, so the content script asks for them over the message API
 * instead of touching `chrome.storage` key layout directly.
 */
async function loadSettings(): Promise<ExtensionSettings> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.runtime.sendMessage) {
    return DEFAULT_SETTINGS;
  }
  try {
    const response = await chromeApi.runtime.sendMessage<
      { type: 'GET_SETTINGS' },
      GetSettingsResponse
    >({ type: 'GET_SETTINGS' });
    return response.ok ? response.data : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

async function loadPersonalDictionary(): Promise<string[]> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.runtime.sendMessage) {
    return [];
  }
  try {
    const response = await chromeApi.runtime.sendMessage<
      { type: 'GET_DICTIONARY' },
      DictionaryResponse
    >({ type: 'GET_DICTIONARY' });
    return response.ok ? sanitizePersonalDictionary(response.data.words) : [];
  } catch {
    return [];
  }
}

/**
 * Common subject/body selectors used by Gmail, Outlook, ProtonMail, Yahoo Mail
 * and generic webmail composers. Order matters: the first visible match wins.
 */
const SUBJECT_SELECTORS = [
  'input[name="subject"]',
  'input[aria-label*="Subject" i]',
  'input[placeholder*="Subject" i]',
  '[role="textbox"][aria-label*="Subject" i]',
];

const BODY_SELECTORS = [
  'div[contenteditable="true"][role="textbox"][aria-label*="Message" i]',
  'div[contenteditable="true"][role="textbox"][aria-label*="Body" i]',
  'div[contenteditable="true"][role="textbox"]',
  'div[contenteditable="true"][data-placeholder]',
  'div[contenteditable="true"][aria-label]',
  'textarea[name="body"]',
  'textarea[aria-label*="Message" i]',
];

function isVisible(element: Element): boolean {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function queryFirstVisible(root: ParentNode, selectors: readonly string[]): HTMLElement | null {
  for (const selector of selectors) {
    let candidates: NodeListOf<Element>;
    try {
      candidates = root.querySelectorAll(selector);
    } catch {
      continue;
    }
    for (const candidate of Array.from(candidates)) {
      if (isVisible(candidate)) {
        return candidate as HTMLElement;
      }
    }
  }
  return null;
}

export interface WebmailComposer {
  subject: HTMLElement | null;
  body: HTMLElement | null;
}

export function findWebmailComposer(root: ParentNode = document): WebmailComposer {
  return {
    subject: queryFirstVisible(root, SUBJECT_SELECTORS),
    body: queryFirstVisible(root, BODY_SELECTORS),
  };
}

/** Insert text while preserving the browser's native undo stack where possible. */
export function insertTextIntoField(element: EditableFieldElement, text: string): boolean {
  if (!element.isConnected) {
    return false;
  }

  const currentLength = readFieldText(element).length;
  replaceFieldRange(element, 0, currentLength, text, text);
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

export function insertEmailDraft(
  subject: string,
  body: string,
): { subject: boolean; body: boolean } {
  const composer = findWebmailComposer();
  return {
    subject: composer.subject ? insertTextIntoField(composer.subject, subject) : false,
    body: composer.body ? insertTextIntoField(composer.body, body) : false,
  };
}

/**
 * Applies a suggestion to the field. When the user has a non-empty selection
 * inside the field, only that range is replaced; otherwise the whole field is
 * replaced. Uses the shared text model so native undo and React inputs keep
 * working.
 */
export function applySuggestionText(
  element: EditableFieldElement,
  text: string,
  expectedOriginalText: string,
): boolean {
  if (!element.isConnected) {
    return false;
  }
  const current = readFieldText(element);
  const selection = captureSelection(element);
  const hasSelection = selection !== null && selection.end > selection.start;
  const selectionStillMatches =
    hasSelection && current.slice(selection.start, selection.end) === expectedOriginalText;

  // Discard a stale suggestion when the user edited the field after it was
  // generated. A selection-only request can still match even though the full
  // field differs from the requested snippet.
  if (current !== expectedOriginalText && !selectionStillMatches) {
    return false;
  }

  if (hasSelection) {
    replaceFieldRange(element, selection.start, selection.end, text, text);
  } else {
    replaceFieldRange(element, 0, current.length, text, text);
  }
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** Copies text to the clipboard, ignoring failures (e.g. missing permission). */
export function copyToClipboard(text: string): void {
  try {
    void navigator.clipboard.writeText(text).catch(() => undefined);
  } catch {
    // Clipboard API unavailable (e.g. insecure context); ignore.
  }
}

async function initContentScript(): Promise<void> {
  const settings = await loadSettings();
  let currentSettings = settings;
  let personalDictionary = await loadPersonalDictionary();

  // Every frame runs the insertion pipeline so cross-origin iframe editors can
  // be reached over postMessage. The suggestion UI and runtime message handling
  // belong to the top frame only.
  const insertion = initInsertionRuntime({ settings });
  if (window.top !== window) {
    return;
  }

  const ui = new SuggestionUI({
    onAccept: (element) => {
      engine.acceptSuggestion(element);
    },
    onReject: (element) => {
      engine.rejectSuggestion(element);
    },
    onRetry: (element) => {
      engine.scheduleCorrection(element);
    },
    onUndo: (element) => {
      engine.undoLastCorrection(element);
    },
    onCancel: (element) => {
      engine.cancelCorrection(element);
    },
    onTransform: (element, action) => {
      void engine.requestTransformation(element, action);
    },
    onAcceptTransformation: (element, original, transformed) => {
      engine.applyTransformation(element, original, transformed);
    },
    onFixSpelling: (element) => {
      engine.scheduleCorrection(element);
    },
    onDraftEmail: (element) => {
      void openEmailComposer(element);
    },
    // New callbacks for translation/improvement suggestions
    onReplaceTranslation: (element, text, originalText) => {
      return applySuggestionText(element, text, originalText);
    },
    onCopyTranslation: (text) => {
      copyToClipboard(text);
    },
    onRegenerateTranslation: (element) => {
      void requestSuggestionPart(element, 'translation');
    },
    onReplaceImprovement: (element, text, originalText) => {
      return applySuggestionText(element, text, originalText);
    },
    onCopyImprovement: (text) => {
      copyToClipboard(text);
    },
    onRegenerateImprovement: (element) => {
      void requestSuggestionPart(element, 'improvement');
    },
    onRetrySuggestions: (element, language) => {
      void requestSuggestions(element, language);
    },
    getIconRect: () => iconRenderer.getButtonRect(),
    onDismiss: (element) => {
      cancelAllSuggestionRequests();
      translationRun += 1;
      improvementRun += 1;
      activeSuggestionField = null;
      if (element.isConnected && isIconEligible(element)) {
        showIconForField(element);
      }
    },
    onRunAction: (element, request) => {
      activeSuggestionField = element;
      void runAction(element, request);
    },
    onCancelAction: (requestId) => {
      cancelSuggestionRequest(requestId);
    },
    onReplaceResult: (element, text, expectedOriginalText) => {
      return applySuggestionText(element, text, expectedOriginalText);
    },
    onCopyResult: (text) => {
      copyToClipboard(text);
    },
    onSavePromptTemplate: (name, instruction) => {
      void savePromptTemplate(name, instruction);
    },
    onDeletePromptTemplate: (id) => {
      void deletePromptTemplate(id);
    },
    onRewriteOptionChange: (option) => {
      void persistSettingsPatch({ lastRewriteOption: option });
    },
    resolveTargetLanguage: (sourceText) => resolveTargetLanguage(sourceText),
  });

  ui.setLastRewriteOption(settings.lastRewriteOption);
  ui.setTemplates(settings.customPromptTemplates);

  const engine = new WritingCorrectionEngine({
    ...toEngineConfig(settings, personalDictionary),
    hostname: location.hostname,
    onStatusChange: (event) => {
      if (event.status === 'loading') {
        ui.showLoading(event.element);
      } else if (event.status === 'error') {
        ui.showError(event.element, event.error);
      } else {
        ui.hideLoading(event.element);
      }
    },
    onSuggestionAvailable: (event) => {
      ui.showSuggestion(event.element, event.suggestion);
    },
    onTransformationAvailable: (event) => {
      ui.showTransformation(event.element, event.originalText, event.transformedText, event.action);
    },
    onSuggestionCleared: (element) => {
      ui.clear(element);
    },
    onCorrectionApplied: (event) => {
      ui.showUndo(event.element);
    },
    onCorrectionUndone: (event) => {
      ui.clear(event.element);
    },
  });

  // Icon renderer for the suggestion icon
  const iconRenderer = new SuggestionIconRenderer();

  // Expose icon surface predicate for outside-click exemption in SuggestionUI
  (window as unknown as { __LW_ICON_SURFACE__?: (node: Node) => boolean }).__LW_ICON_SURFACE__ = (
    node,
  ) => iconRenderer.contains(node);

  engine.start();

  // Initialize live spelling controller
  const liveSpelling = initLiveSpelling({
    settings: currentSettings,
    hostname: location.hostname,
    dictionary: personalDictionary,
  });

  // Track the currently active field and in-flight suggestion requests.
  let activeTranslationRequestId: number | null = null;
  let activeImprovementRequestId: number | null = null;
  let activeSuggestionField: EditableFieldElement | null = null;
  let translationRun = 0;
  let improvementRun = 0;

  /** Whether the field may receive the suggestion icon under current settings. */
  function isIconEligible(element: EditableFieldElement): boolean {
    if (!currentSettings.enabled) {
      return false;
    }
    if (isDomainExcluded(location.hostname, currentSettings.excludedDomains)) {
      return false;
    }
    return isEligibleField(element, {
      excludedSelectors: currentSettings.excludedSelectors,
    });
  }

  function isCurrentSiteExcluded(): boolean {
    return isDomainExcluded(location.hostname, currentSettings.excludedDomains);
  }

  function showDomainExcluded(field: EditableFieldElement): void {
    ui.showError(field, {
      code: 'DOMAIN_EXCLUDED',
      message: 'Local Writer is disabled on this site.',
      retryable: false,
    });
  }

  async function openEmailComposer(field: EditableFieldElement): Promise<void> {
    if (!currentSettings.enabled || isCurrentSiteExcluded()) {
      showDomainExcluded(field);
      return;
    }
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      showMessagingUnavailable(field);
      return;
    }
    try {
      const response = await chromeApi.runtime.sendMessage<
        { type: typeof OPEN_EMAIL_COMPOSER_TYPE },
        OpenEmailComposerResponse
      >({ type: OPEN_EMAIL_COMPOSER_TYPE });
      if (!response.ok) {
        ui.showError(field, response.error);
      }
    } catch (error) {
      showSuggestionFailure(field, error);
    }
  }

  function cancelSuggestionRequest(requestId: number | null): void {
    if (requestId === null) {
      return;
    }
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      return;
    }
    void chromeApi.runtime
      .sendMessage<{ type: 'CANCEL_REQUEST'; requestId: number }, CancelRequestResponse>({
        type: 'CANCEL_REQUEST',
        requestId,
      })
      .catch(() => undefined);
  }

  function cancelAllSuggestionRequests(): void {
    cancelSuggestionRequest(activeTranslationRequestId);
    cancelSuggestionRequest(activeImprovementRequestId);
    activeTranslationRequestId = null;
    activeImprovementRequestId = null;
  }

  // ===== Quick Actions Menu plumbing =====

  type ActionKind = 'summarize' | 'explain' | 'translate' | 'rewrite' | 'custom_prompt';

  interface ActionRunRequest {
    action: ActionKind;
    requestId: number;
    context: ActionContext;
  }

  /** Fields whose translate source could not be detected once; retries guess. */
  const translateDetectionRetries = new WeakMap<EditableFieldElement, string>();

  function resolveTargetLanguage(sourceText: string): LanguageCode {
    const configured = currentSettings.translationSettings.targetLanguage;
    if (isValidLanguageCode(configured)) {
      return configured;
    }
    return detectLanguage(sourceText) === 'en' ? 'fr' : 'en';
  }

  function toResultError(error: SerializedError): ResultError {
    const supported: ReadonlyArray<ResultError['code']> = [
      'STREAMING_CANCELLED',
      'LANGUAGE_DETECTION_FAILED',
      'CONNECTION_FAILED',
      'MODEL_NOT_FOUND',
      'TIMEOUT',
      'HTTP_ERROR',
    ];
    const code = supported.includes(error.code as ResultError['code'])
      ? (error.code as ResultError['code'])
      : 'CONNECTION_FAILED';
    return {
      code,
      message: error.message,
      retryable: error.retryable,
      ...(error.code === 'LANGUAGE_DETECTION_FAILED' ? { manualLanguageSelector: true } : {}),
    };
  }

  function failAction(requestId: number, message: string, retryable = true): void {
    ui.failResult(requestId, {
      code: 'CONNECTION_FAILED',
      message,
      retryable,
    });
  }

  async function runAction(
    element: EditableFieldElement,
    request: ActionRunRequest,
  ): Promise<void> {
    if (!currentSettings.enabled || isCurrentSiteExcluded()) {
      failAction(request.requestId, 'Local Writer is disabled on this site.', false);
      return;
    }
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      failAction(request.requestId, 'Chrome runtime messaging unavailable. Reload the page.', true);
      return;
    }

    const { action, requestId, context } = request;

    try {
      switch (action) {
        case 'summarize': {
          const response = await chromeApi.runtime.sendMessage<
            { type: 'SUMMARIZE_TEXT'; requestId: number; text: string },
            SummarizeTextResponse
          >({ type: 'SUMMARIZE_TEXT', requestId, text: context.sourceText });
          if (!response.ok) {
            ui.failResult(requestId, toResultError(response.error));
            return;
          }
          ui.completeResult(requestId, response.data.improvedText);
          return;
        }
        case 'explain': {
          const response = await chromeApi.runtime.sendMessage<
            { type: 'EXPLAIN_TEXT'; requestId: number; text: string },
            ExplainTextResponse
          >({ type: 'EXPLAIN_TEXT', requestId, text: context.sourceText });
          if (!response.ok) {
            ui.failResult(requestId, toResultError(response.error));
            return;
          }
          ui.completeResult(requestId, response.data.improvedText);
          return;
        }
        case 'rewrite': {
          const variant: RewriteOptionId =
            context.rewriteVariant ?? currentSettings.lastRewriteOption;
          const response = await chromeApi.runtime.sendMessage<
            { type: 'REWRITE_TEXT'; requestId: number; text: string; variant: RewriteOptionId },
            RewriteTextResponse
          >({ type: 'REWRITE_TEXT', requestId, text: context.sourceText, variant });
          if (!response.ok) {
            ui.failResult(requestId, toResultError(response.error));
            return;
          }
          ui.completeResult(requestId, response.data.improvedText);
          return;
        }
        case 'custom_prompt': {
          const instruction = context.customInstruction?.trim() ?? '';
          if (instruction.length === 0) {
            ui.failResult(requestId, {
              code: 'CONNECTION_FAILED',
              message: 'Enter an instruction to run.',
              retryable: false,
            });
            return;
          }
          const response = await chromeApi.runtime.sendMessage<
            {
              type: 'CUSTOM_PROMPT';
              requestId: number;
              instruction: string;
              contextText?: string;
            },
            CustomPromptResponse
          >({
            type: 'CUSTOM_PROMPT',
            requestId,
            instruction,
            ...(context.sourceText.length > 0 ? { contextText: context.sourceText } : {}),
          });
          if (!response.ok) {
            ui.failResult(requestId, toResultError(response.error));
            return;
          }
          ui.completeResult(requestId, response.data.improvedText);
          return;
        }
        case 'translate': {
          const detected = detectLanguage(context.sourceText);
          const previouslyFailed = translateDetectionRetries.get(element) === context.sourceText;
          let sourceLanguage: SupportedLanguage;
          if (detected === 'unknown') {
            if (!previouslyFailed) {
              translateDetectionRetries.set(element, context.sourceText);
              ui.failResult(requestId, {
                code: 'LANGUAGE_DETECTION_FAILED',
                message:
                  "Couldn't detect the language. Choose the target language and retry, or type a longer sentence.",
                retryable: true,
                manualLanguageSelector: true,
              });
              return;
            }
            sourceLanguage = context.selectedLanguage === 'en' ? 'fr' : 'en';
          } else {
            sourceLanguage = detected;
          }
          const targetLanguage =
            context.selectedLanguage ??
            resolveTranslationRequest(
              currentSettings.translationSettings,
              detected === 'unknown' ? 'unknown' : detected,
              location.hostname,
            ).targetLanguage;
          const response = await chromeApi.runtime.sendMessage<
            {
              type: 'TRANSLATE_TEXT';
              requestId: number;
              text: string;
              sourceLanguage: SupportedLanguage;
              targetLanguage: LanguageCode;
            },
            TranslateTextResponse
          >({
            type: 'TRANSLATE_TEXT',
            requestId,
            text: context.sourceText,
            sourceLanguage,
            targetLanguage,
          });
          if (!response.ok) {
            ui.failResult(requestId, toResultError(response.error));
            return;
          }
          ui.completeResult(requestId, response.data.translatedText);
          return;
        }
      }
    } catch (error) {
      ui.failResult(requestId, {
        code: 'CONNECTION_FAILED',
        message:
          error instanceof Error ? error.message : 'Failed to connect to the suggestion service.',
        retryable: true,
      });
    }
  }

  async function persistSettingsPatch(patch: Partial<ExtensionSettings>): Promise<void> {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      return;
    }
    try {
      const response = await chromeApi.runtime.sendMessage<
        { type: 'UPDATE_SETTINGS'; settings: Partial<ExtensionSettings> },
        UpdateSettingsResponse
      >({ type: 'UPDATE_SETTINGS', settings: patch });
      if (response.ok) {
        currentSettings = response.data;
      }
    } catch {
      // Storage failures should not break the in-page surface.
    }
  }

  function createTemplateId(): string {
    try {
      return crypto.randomUUID();
    } catch {
      return `tpl-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
    }
  }

  async function savePromptTemplate(name: string, instruction: string): Promise<void> {
    const template: SavedPromptTemplate = {
      id: createTemplateId(),
      name: name.trim().slice(0, 100),
      instruction: instruction.trim().slice(0, 2000),
      createdAt: Date.now(),
    };
    const templates = [template, ...currentSettings.customPromptTemplates].slice(0, 50);
    await persistSettingsPatch({ customPromptTemplates: templates });
    ui.setTemplates(currentSettings.customPromptTemplates);
  }

  async function deletePromptTemplate(id: string): Promise<void> {
    const templates = currentSettings.customPromptTemplates.filter(
      (template) => template.id !== id,
    );
    await persistSettingsPatch({ customPromptTemplates: templates });
    ui.setTemplates(currentSettings.customPromptTemplates);
  }

  function showMessagingUnavailable(field: EditableFieldElement): void {
    ui.showError(field, {
      code: 'CONNECTION_FAILED',
      message: 'Chrome runtime messaging unavailable. Reload the page and try again.',
      retryable: true,
    });
  }

  function showSuggestionFailure(field: EditableFieldElement, error: unknown): void {
    ui.showError(field, {
      code: 'CONNECTION_FAILED',
      message: error instanceof Error ? error.message : 'Failed to connect to suggestion service',
      retryable: true,
    });
  }

  /**
   * Resolves the text to send for suggestions, applying the empty-field and
   * length-limit rules. Oversized fields fall back to the user's selection.
   * Returns null after showing the relevant panel state.
   */
  function resolveSuggestionText(field: EditableFieldElement): string | null {
    const fieldText = readFieldText(field);
    if (fieldText.trim().length === 0) {
      ui.showEmpty(field);
      return null;
    }

    if (fieldText.length <= MAX_SUGGESTION_TEXT_LENGTH) {
      return fieldText;
    }

    // For oversized fields, process only the user's selection when it fits.
    const selection = captureSelection(field);
    const selectedText =
      selection && selection.end > selection.start
        ? fieldText.slice(selection.start, selection.end)
        : '';
    if (selectedText.trim().length > 0 && selectedText.length <= MAX_SUGGESTION_TEXT_LENGTH) {
      return selectedText;
    }

    ui.showLengthLimit(field);
    return null;
  }

  /**
   * Requests translation and improvement suggestions for the given field.
   * Runs language detection locally, then renders each suggestion as soon as it
   * resolves so neither one waits for the other.
   */
  async function requestSuggestions(
    field: EditableFieldElement,
    languageOverride?: 'en' | 'fr',
  ): Promise<void> {
    if (!currentSettings.enabled || isCurrentSiteExcluded()) {
      showDomainExcluded(field);
      return;
    }
    const text = resolveSuggestionText(field);
    if (text === null) {
      return;
    }

    activeSuggestionField = field;

    // Detect language locally unless the user picked one in the error card.
    const lang = languageOverride ?? detectLanguage(text);
    if (lang === 'unknown') {
      ui.showError(field, {
        code: 'INVALID_INPUT',
        message:
          "Couldn't detect the language. Try typing a longer sentence or choose a language manually.",
        retryable: true,
      });
      return;
    }

    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      showMessagingUnavailable(field);
      return;
    }

    // Cancel obsolete work, then start a fresh pair of requests.
    cancelAllSuggestionRequests();
    const translationRequestId = nextRequestId();
    const improvementRequestId = nextRequestId();
    const currentTranslationRun = ++translationRun;
    const currentImprovementRun = ++improvementRun;
    activeTranslationRequestId = translationRequestId;
    activeImprovementRequestId = improvementRequestId;
    activeSuggestionField = field;

    const { sourceLanguage, targetLanguage } = resolveTranslationRequest(
      currentSettings.translationSettings,
      lang,
      location.hostname,
    );

    ui.showSuggestionsLoading(field, { translation: true, improvement: true });

    const translatePayload = {
      type: 'TRANSLATE_TEXT' as const,
      requestId: translationRequestId,
      text,
      sourceLanguage,
      targetLanguage,
    };
    const improvePayload = {
      type: 'IMPROVE_TEXT' as const,
      requestId: improvementRequestId,
      text,
      language: lang,
    };

    const translationPromise = chromeApi.runtime
      .sendMessage<typeof translatePayload, TranslateTextResponse>(translatePayload)
      .then((response) => {
        if (currentTranslationRun !== translationRun) {
          return;
        }
        if (!response.ok) {
          ui.showError(field, response.error);
          return;
        }
        ui.showTranslation(field, {
          originalText: text,
          translatedText: response.data.translatedText,
          sourceLanguage,
          targetLanguage,
        });
      })
      .catch((error: unknown) => {
        if (currentTranslationRun !== translationRun) {
          return;
        }
        showSuggestionFailure(field, error);
      })
      .finally(() => {
        if (activeTranslationRequestId === translationRequestId) {
          activeTranslationRequestId = null;
        }
      });

    const improvementPromise = chromeApi.runtime
      .sendMessage<typeof improvePayload, ImproveTextResponse>(improvePayload)
      .then((response) => {
        if (currentImprovementRun !== improvementRun) {
          return;
        }
        if (!response.ok) {
          ui.showError(field, response.error);
          return;
        }
        ui.showImprovement(field, {
          originalText: text,
          improvedText: response.data.improvedText,
          language: lang,
        });
      })
      .catch((error: unknown) => {
        if (currentImprovementRun !== improvementRun) {
          return;
        }
        showSuggestionFailure(field, error);
      })
      .finally(() => {
        if (activeImprovementRequestId === improvementRequestId) {
          activeImprovementRequestId = null;
        }
      });

    await Promise.allSettled([translationPromise, improvementPromise]);
  }

  /**
   * Regenerates a single suggestion (translation or improvement) while keeping
   * the other one on screen. Used by the per-suggestion "Regenerate" buttons.
   */
  async function requestSuggestionPart(
    field: EditableFieldElement,
    part: 'translation' | 'improvement',
  ): Promise<void> {
    if (!currentSettings.enabled || isCurrentSiteExcluded()) {
      showDomainExcluded(field);
      return;
    }
    const text = resolveSuggestionText(field);
    if (text === null) {
      return;
    }

    activeSuggestionField = field;

    const lang = detectLanguage(text);
    if (lang === 'unknown') {
      ui.showError(field, {
        code: 'INVALID_INPUT',
        message:
          "Couldn't detect the language. Try typing a longer sentence or choose a language manually.",
        retryable: true,
      });
      return;
    }

    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      showMessagingUnavailable(field);
      return;
    }

    if (part === 'translation') {
      cancelSuggestionRequest(activeTranslationRequestId);
      const requestId = nextRequestId();
      const currentRun = ++translationRun;
      activeTranslationRequestId = requestId;

      const { sourceLanguage, targetLanguage } = resolveTranslationRequest(
        currentSettings.translationSettings,
        lang,
        location.hostname,
      );
      ui.showTranslationLoading(field);
      const payload = {
        type: 'TRANSLATE_TEXT' as const,
        requestId,
        text,
        sourceLanguage,
        targetLanguage,
      };
      try {
        const response = await chromeApi.runtime.sendMessage<typeof payload, TranslateTextResponse>(
          payload,
        );
        if (currentRun !== translationRun) {
          return;
        }
        if (!response.ok) {
          ui.showError(field, response.error);
          return;
        }
        ui.showTranslation(field, {
          originalText: text,
          translatedText: response.data.translatedText,
          sourceLanguage,
          targetLanguage,
        });
      } catch (error) {
        if (currentRun !== translationRun) {
          return;
        }
        showSuggestionFailure(field, error);
      } finally {
        if (activeTranslationRequestId === requestId) {
          activeTranslationRequestId = null;
        }
      }
      return;
    }

    cancelSuggestionRequest(activeImprovementRequestId);
    const requestId = nextRequestId();
    const currentRun = ++improvementRun;
    activeImprovementRequestId = requestId;

    ui.showImprovementLoading(field);
    const payload = {
      type: 'IMPROVE_TEXT' as const,
      requestId,
      text,
      language: lang,
    };
    try {
      const response = await chromeApi.runtime.sendMessage<typeof payload, ImproveTextResponse>(
        payload,
      );
      if (currentRun !== improvementRun) {
        return;
      }
      if (!response.ok) {
        ui.showError(field, response.error);
        return;
      }
      ui.showImprovement(field, {
        originalText: text,
        improvedText: response.data.improvedText,
        language: lang,
      });
    } catch (error) {
      if (currentRun !== improvementRun) {
        return;
      }
      showSuggestionFailure(field, error);
    } finally {
      if (activeImprovementRequestId === requestId) {
        activeImprovementRequestId = null;
      }
    }
  }

  // Show/hide icon handlers
  function showIconForField(field: EditableFieldElement): void {
    iconRenderer.showFor(field, () => {
      activeSuggestionField = field;
      ui.showMenu(field);
    });
  }

  function hideIcon(): void {
    iconRenderer.hide();
  }

  /** Single visibility predicate combining pointer, focus, and panel state. */
  function keepIconVisible(): boolean {
    return (
      iconRenderer.isFocused() || iconRenderer.isPointerOver() || ui.isPanelFocused() || ui.isOpen()
    );
  }

  // Track hover/focus state
  let hoverTimeout: ReturnType<typeof setTimeout> | null = null;
  let focusTimeout: ReturnType<typeof setTimeout> | null = null;
  const ICON_SHOW_DELAY_MS = 50;
  const ICON_HIDE_GRACE_MS = 200;

  // Wire up focus/hover via direct event listeners on document
  document.addEventListener(
    'focusin',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field && isIconEligible(field)) {
        if (focusTimeout) clearTimeout(focusTimeout);
        focusTimeout = setTimeout(() => {
          showIconForField(field);
        }, ICON_SHOW_DELAY_MS);
      }
    },
    true,
  );

  document.addEventListener(
    'focusout',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field) {
        if (ui.isErrorOpen() && activeSuggestionField === field) {
          const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
          if (!next || (!ui.contains(next) && !iconRenderer.contains(next))) {
            ui.dismiss();
          }
        }

        if (focusTimeout) clearTimeout(focusTimeout);
        focusTimeout = setTimeout(() => {
          if (!keepIconVisible()) {
            hideIcon();
          }
        }, ICON_HIDE_GRACE_MS);
      }
    },
    true,
  );

  document.addEventListener(
    'mouseover',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field && isIconEligible(field)) {
        if (hoverTimeout) clearTimeout(hoverTimeout);
        hoverTimeout = setTimeout(() => {
          showIconForField(field);
        }, ICON_SHOW_DELAY_MS);
      }
      // Also cancel hide when pointer enters the icon itself
      if (iconRenderer.contains(event.target as Node | null)) {
        if (hoverTimeout) clearTimeout(hoverTimeout);
        if (focusTimeout) clearTimeout(focusTimeout);
      }
    },
    true,
  );

  document.addEventListener(
    'mouseout',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field) {
        if (hoverTimeout) clearTimeout(hoverTimeout);
        hoverTimeout = setTimeout(() => {
          if (!keepIconVisible()) {
            hideIcon();
          }
        }, ICON_HIDE_GRACE_MS);
      }
      // Also schedule hide when pointer leaves the icon
      if (iconRenderer.contains(event.target as Node | null)) {
        if (hoverTimeout) clearTimeout(hoverTimeout);
        hoverTimeout = setTimeout(() => {
          if (!keepIconVisible()) {
            hideIcon();
          }
        }, ICON_HIDE_GRACE_MS);
      }
    },
    true,
  );

  // Keyboard: Tab from field to icon
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const field = resolveEditableFieldFromTarget(event.target);
      if (field && isIconEligible(field)) {
        // Ensure icon is shown for this field before focus moves
        if (focusTimeout) clearTimeout(focusTimeout);
        showIconForField(field);
        // Focus the icon on next tick so the show animation completes
        setTimeout(() => {
          if (iconRenderer.getAnchorField() === field) {
            iconRenderer.focus();
          }
        }, 0);
      }
    },
    true,
  );

  // Editing the field invalidates in-flight suggestions and stale results.
  document.addEventListener(
    'input',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (!field || activeSuggestionField !== field) {
        return;
      }
      const hadActiveRequest =
        activeTranslationRequestId !== null || activeImprovementRequestId !== null;
      if (!hadActiveRequest && !ui.isOpen()) {
        return;
      }
      cancelAllSuggestionRequests();
      translationRun += 1;
      improvementRun += 1;
      activeSuggestionField = null;
      if (ui.isOpen()) {
        ui.dismiss();
      }
    },
    true,
  );

  // Make the rewrite menu reachable even when the field is empty or shorter than
  // the minimum correction length (US3 "continue writing" scenario).
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.altKey || !event.shiftKey || event.key.toLowerCase() !== 'w') {
        return;
      }
      const field = resolveEditableFieldFromTarget(event.target);
      if (!field) {
        return;
      }
      event.preventDefault();
      if (isCurrentSiteExcluded()) {
        showDomainExcluded(field);
        return;
      }
      activeSuggestionField = field;
      ui.showAssistant(field);
    },
    true,
  );

  const chromeApi = getChromeApi();

  function applySettings(nextSettings: ExtensionSettings): void {
    currentSettings = nextSettings;
    ui.setLastRewriteOption(nextSettings.lastRewriteOption);
    ui.setTemplates(nextSettings.customPromptTemplates);
    engine.updateConfig(toEngineConfig(nextSettings, personalDictionary));
    liveSpelling.controller.updateConfig(nextSettings);
    insertion.updateConfig(nextSettings);

    if (isCurrentSiteExcluded()) {
      cancelAllSuggestionRequests();
      translationRun += 1;
      improvementRun += 1;
      activeSuggestionField = null;
      if (ui.isOpen()) {
        ui.dismiss();
      }
      hideIcon();
      return;
    }

    const anchor = iconRenderer.getAnchorField();
    if (anchor !== null && !isIconEligible(anchor)) {
      hideIcon();
    }
  }

  async function refreshSettingsFromStore(): Promise<void> {
    applySettings(await loadSettings());
  }

  if (chromeApi?.storage.onChanged) {
    chromeApi.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local') {
        if (changes['settings.local']) {
          void refreshSettingsFromStore();
        }

        if (changes['personalDictionary']) {
          personalDictionary = sanitizePersonalDictionary(changes['personalDictionary'].newValue);
          engine.updateConfig({ personalDictionary });
          liveSpelling.controller.updateDictionary(personalDictionary);
        }
      }

      if (areaName === 'sync' && changes['settings.sync']) {
        void refreshSettingsFromStore();
      }
    });
  }

  if (chromeApi?.runtime.onMessage) {
    chromeApi.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
      if (
        typeof message === 'object' &&
        message !== null &&
        (message as { type?: unknown }).type === 'INSERT_EMAIL_DRAFT'
      ) {
        const payload = message as { subject?: unknown; body?: unknown };
        if (typeof payload.subject !== 'string' || typeof payload.body !== 'string') {
          sendResponse({ ok: true, data: { subject: false, body: false } });
          return true;
        }
        if (!currentSettings.enabled || isCurrentSiteExcluded()) {
          sendResponse({ ok: true, data: { subject: false, body: false } });
          return true;
        }
        const subjectText = payload.subject;
        const bodyText = payload.body;
        void (async () => {
          const composer = findWebmailComposer();
          const subject = composer.subject
            ? insertTextIntoField(composer.subject, subjectText)
            : false;
          const bodyElement = composer.body;
          const tracked = insertion.controller.getTargetElement();
          const bodyResult =
            bodyElement && tracked !== bodyElement
              ? await insertion.controller.insertIntoElement(bodyElement, bodyText)
              : await insertion.controller.insertText(bodyText);
          sendResponse({ ok: true, data: { subject, body: bodyResult.success } });
        })();
        return true;
      }

      // Handle GET_PAGE_CONTEXT for popup
      if (
        typeof message === 'object' &&
        message !== null &&
        (message as { type?: unknown }).type === 'GET_PAGE_CONTEXT'
      ) {
        const field = resolveEditableFieldFromTarget(document.activeElement);
        const excluded = isCurrentSiteExcluded();
        sendResponse({
          ok: true,
          data: {
            hostname: location.hostname,
            href: location.href,
            excluded,
            eligible:
              !excluded &&
              field !== null &&
              isEligibleField(field, {
                excludedSelectors: currentSettings.excludedSelectors,
              }),
          },
        });
        return true;
      }

      return false;
    });
  }

  // The user may focus an eligible field while settings are still loading;
  // that `focusin` fires before the listeners above exist, so adopt it now.
  const initiallyFocused = resolveEditableFieldFromTarget(document.activeElement);
  if (initiallyFocused !== null && isIconEligible(initiallyFocused)) {
    showIconForField(initiallyFocused);
  }
}

void initContentScript();
