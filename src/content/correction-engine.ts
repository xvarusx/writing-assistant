import { DEFAULT_DEBOUNCE_MS, DEFAULT_MIN_TEXT_LENGTH, DEFAULT_MODEL } from '../shared/default.ts';
import { preservesProtectedTokens } from '../shared/dictionary.ts';
import { serializeError } from '../shared/errors.ts';
import type {
  CancelRequestResponse,
  CorrectTextResponse,
  TransformTextResponse,
  TransformationResult,
  TransformAction,
} from '../shared/messages.ts';
import { nextRequestId } from '../shared/request-id.ts';
import { getChromeApi } from '../shared/storage.ts';
import type {
  CorrectionMode,
  CorrectionResult,
  SerializedError,
  SupportedLanguage,
} from '../shared/types.ts';
import {
  captureSelection,
  mapSelectionSnapshot,
  restoreSelection,
  type SelectionSnapshot,
} from './cursor-manager.ts';
import {
  extractFieldText,
  isDomainExcluded,
  isEligibleField,
  isTextEligible,
  type EditableFieldElement,
} from './field-detector.ts';
import {
  writeFieldText,
  replaceWordAtCaret,
  buildFieldTextModel,
  domPointFromOffset,
} from './field-text.ts';
import { InputObserver } from './input-observer.ts';

export interface CorrectionEngine {
  observe(element: HTMLElement): void;
  scheduleCorrection(element: HTMLElement): void;
  cancelCorrection(element: HTMLElement): void;
  applyCorrection(element: HTMLElement, original: string, corrected: string): boolean;
}

export interface PendingSuggestion {
  requestId: number;
  originalText: string;
  correctedText: string;
  model: string;
  createdAt: number;
}

export interface UndoEntry {
  before: string;
  after: string;
  selectionBefore: SelectionSnapshot | null;
  timestamp: number;
}

export interface CorrectionTransport {
  requestCorrection(params: {
    requestId: number;
    text: string;
    language: SupportedLanguage;
    model?: string;
  }): Promise<CorrectionResult>;
  cancelCorrection(requestId: number): Promise<void>;
  transformText?(params: {
    requestId: number;
    text: string;
    action: TransformAction;
    language?: SupportedLanguage;
    model?: string;
  }): Promise<TransformationResult>;
  // Auto-correction
  requestAutoCorrection?(params: {
    requestId: number;
    word: string;
    startOffset: number;
    endOffset: number;
    language: string;
    isCapitalized: boolean;
    isAllCaps: boolean;
    contextBefore: string;
    contextAfter: string;
    model?: string;
  }): Promise<{
    correctedText: string;
    changed: boolean;
    confidence: number;
    model: string;
    durationMs: number;
  }>;
}

export interface CorrectionEngineConfig {
  enabled: boolean;
  mode: CorrectionMode;
  language: SupportedLanguage;
  model: string;
  debounceMs: number;
  minTextLength: number;
  hostname: string;
  excludedDomains: readonly string[];
  excludedSelectors: readonly string[];
  personalDictionary: readonly string[];
  maxUndoEntries: number;
  // Auto-correction settings
  autoCorrectEnabled: boolean;
  autoCorrectDebounceMs: number;
  autoCorrectMinWordLength: number;
  autoCorrectMaxWordLength: number;
  autoCorrectLanguage: string;
  autoCorrectIgnoreList: readonly string[];
  autoCorrectPerLanguageEnabled: Record<string, boolean>;
  autoCorrectPerSiteDisabled: Record<string, boolean>;
  autoCorrectShowHighlight: boolean;
  highlightDurationMs: number;
}

export interface CorrectionEngineCallbacks {
  onStatusChange?: (event: {
    element: EditableFieldElement;
    status: 'idle' | 'loading' | 'error';
    error?: SerializedError;
  }) => void;
  onSuggestionAvailable?: (event: {
    element: EditableFieldElement;
    suggestion: PendingSuggestion;
  }) => void;
  onTransformationAvailable?: (event: {
    element: EditableFieldElement;
    originalText: string;
    transformedText: string;
    action: TransformAction;
  }) => void;
  onSuggestionCleared?: (
    element: EditableFieldElement,
    reason: 'accepted' | 'rejected' | 'user-edited' | 'cancelled' | 'invalidated',
  ) => void;
  onCorrectionApplied?: (event: {
    element: EditableFieldElement;
    originalText: string;
    correctedText: string;
    canUndo: boolean;
  }) => void;
  onCorrectionUndone?: (event: { element: EditableFieldElement; restoredText: string }) => void;
  // Auto-correction callbacks
  onAutoCorrectWord?: (event: {
    element: EditableFieldElement;
    word: string;
    startOffset: number;
    endOffset: number;
    language: string;
    isCapitalized: boolean;
    isAllCaps: boolean;
    contextBefore: string;
    contextAfter: string;
  }) => void;
  onAutoCorrectionApplied?: (event: {
    element: EditableFieldElement;
    originalWord: string;
    correctedWord: string;
    startOffset: number;
    endOffset: number;
    language: string;
    confidence: number;
    canUndo: boolean;
  }) => void;
  onAutoCorrectionUndone?: (event: {
    element: EditableFieldElement;
    originalWord: string;
    restoredWord: string;
    startOffset: number;
    endOffset: number;
  }) => void;
}

export interface WritingCorrectionEngineOptions
  extends Partial<CorrectionEngineConfig>, CorrectionEngineCallbacks {
  root?: ParentNode;
  transport?: CorrectionTransport;
}

interface FieldCorrectionState {
  activeRequestId: number | null;
  activeTransformationId: number | null;
  activeSnapshot: string | null;
  lastProcessedText: string | null;
  pendingSuggestion: PendingSuggestion | null;
  undoStack: UndoEntry[];
  isApplyingCorrection: boolean;
}

export class ChromeRuntimeCorrectionTransport implements CorrectionTransport {
  async requestCorrection(params: {
    requestId: number;
    text: string;
    language: SupportedLanguage;
    model?: string;
  }): Promise<CorrectionResult> {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      throw new Error('Chrome runtime messaging is unavailable.');
    }

    const payload: {
      type: 'CORRECT_TEXT';
      requestId: number;
      text: string;
      language: SupportedLanguage;
      model?: string;
    } = {
      type: 'CORRECT_TEXT',
      requestId: params.requestId,
      text: params.text,
      language: params.language,
    };
    if (params.model !== undefined) {
      payload.model = params.model;
    }

    const response = await chromeApi.runtime.sendMessage<typeof payload, CorrectTextResponse>(
      payload,
    );
    if (!response.ok) {
      throw Object.assign(new Error(response.error.message), { serializedError: response.error });
    }
    return response.data;
  }

  async cancelCorrection(requestId: number): Promise<void> {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      return;
    }
    try {
      await chromeApi.runtime.sendMessage<
        { type: 'CANCEL_REQUEST'; requestId: number },
        CancelRequestResponse
      >({
        type: 'CANCEL_REQUEST',
        requestId,
      });
    } catch {
      // Ignore cancellation errors if the service worker was suspended or unloaded.
    }
  }

  async transformText(params: {
    requestId: number;
    text: string;
    action: TransformAction;
    language?: SupportedLanguage;
    model?: string;
  }): Promise<TransformationResult> {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      throw new Error('Chrome runtime messaging is unavailable.');
    }

    const payload = {
      type: 'TRANSFORM_TEXT' as const,
      requestId: params.requestId,
      text: params.text,
      action: params.action,
      language: params.language,
      model: params.model,
    };

    const response = await chromeApi.runtime.sendMessage<typeof payload, TransformTextResponse>(
      payload,
    );
    if (!response.ok) {
      throw Object.assign(new Error(response.error.message), { serializedError: response.error });
    }
    return response.data;
  }

  async requestAutoCorrection(params: {
    requestId: number;
    word: string;
    startOffset: number;
    endOffset: number;
    language: string;
    isCapitalized: boolean;
    isAllCaps: boolean;
    contextBefore: string;
    contextAfter: string;
    model?: string;
  }): Promise<{
    correctedText: string;
    changed: boolean;
    confidence: number;
    model: string;
    durationMs: number;
  }> {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      throw new Error('Chrome runtime messaging is unavailable.');
    }

    const payload = {
      type: 'CORRECT_WORD' as const,
      requestId: params.requestId,
      word: {
        text: params.word,
        startOffset: params.startOffset,
        endOffset: params.endOffset,
        language: params.language,
        isCapitalized: params.isCapitalized,
        isAllCaps: params.isAllCaps,
        contextBefore: params.contextBefore,
        contextAfter: params.contextAfter,
      },
      model: params.model,
    };

    const response = await chromeApi.runtime.sendMessage<
      typeof payload,
      {
        ok: boolean;
        data?: {
          correctedText: string;
          changed: boolean;
          confidence: number;
          model: string;
          durationMs: number;
        };
        error?: { code: string; message: string; retryable: boolean };
      }
    >(payload);

    if (!response.ok) {
      throw Object.assign(new Error(response.error?.message ?? 'Auto-correction failed'), {
        serializedError: response.error,
      });
    }
    const data = response.data;
    if (!data) throw new Error('Auto-correction failed: no data');
    return data;
  }
}

export class WritingCorrectionEngine implements CorrectionEngine {
  private readonly transport: CorrectionTransport;
  private readonly callbacks: CorrectionEngineCallbacks;
  private readonly observer: InputObserver;
  private readonly fieldStates = new WeakMap<EditableFieldElement, FieldCorrectionState>();
  private readonly suppressedWords = new Set<string>();
  private readonly lastAutoCorrection = new WeakMap<
    EditableFieldElement,
    { originalWord: string; correctedWord: string }
  >();
  private config: CorrectionEngineConfig;

  constructor(options: WritingCorrectionEngineOptions = {}) {
    this.transport = options.transport ?? new ChromeRuntimeCorrectionTransport();
    this.callbacks = {
      ...(options.onStatusChange ? { onStatusChange: options.onStatusChange } : {}),
      ...(options.onSuggestionAvailable
        ? { onSuggestionAvailable: options.onSuggestionAvailable }
        : {}),
      ...(options.onSuggestionCleared ? { onSuggestionCleared: options.onSuggestionCleared } : {}),
      ...(options.onCorrectionApplied ? { onCorrectionApplied: options.onCorrectionApplied } : {}),
      ...(options.onCorrectionUndone ? { onCorrectionUndone: options.onCorrectionUndone } : {}),
      ...(options.onAutoCorrectWord ? { onAutoCorrectWord: options.onAutoCorrectWord } : {}),
      ...(options.onAutoCorrectionApplied
        ? { onAutoCorrectionApplied: options.onAutoCorrectionApplied }
        : {}),
      ...(options.onAutoCorrectionUndone
        ? { onAutoCorrectionUndone: options.onAutoCorrectionUndone }
        : {}),
    };
    this.config = {
      enabled: options.enabled ?? true,
      mode: options.mode ?? 'suggestion',
      language: options.language ?? 'auto',
      model: options.model ?? DEFAULT_MODEL,
      debounceMs: options.debounceMs ?? DEFAULT_DEBOUNCE_MS,
      minTextLength: options.minTextLength ?? DEFAULT_MIN_TEXT_LENGTH,
      hostname: options.hostname ?? (typeof location !== 'undefined' ? location.hostname : ''),
      excludedDomains: options.excludedDomains ?? [],
      excludedSelectors: options.excludedSelectors ?? [],
      personalDictionary: options.personalDictionary ?? [],
      maxUndoEntries: options.maxUndoEntries ?? 20,
      // Auto-correction settings
      autoCorrectEnabled: options.autoCorrectEnabled ?? false,
      autoCorrectDebounceMs: options.autoCorrectDebounceMs ?? 50,
      autoCorrectMinWordLength: options.autoCorrectMinWordLength ?? 2,
      autoCorrectMaxWordLength: options.autoCorrectMaxWordLength ?? 50,
      autoCorrectLanguage: options.autoCorrectLanguage ?? 'auto',
      autoCorrectIgnoreList: options.autoCorrectIgnoreList ?? [],
      autoCorrectPerLanguageEnabled: options.autoCorrectPerLanguageEnabled ?? {},
      autoCorrectPerSiteDisabled: options.autoCorrectPerSiteDisabled ?? {},
      autoCorrectShowHighlight: options.autoCorrectShowHighlight ?? true,
      highlightDurationMs: options.highlightDurationMs ?? 1000,
    };

    this.observer = new InputObserver({
      ...(options.root ? { root: options.root } : {}),
      enabled: this.config.enabled,
      debounceMs: this.config.debounceMs,
      minTextLength: this.config.minTextLength,
      hostname: this.config.hostname,
      excludedDomains: this.config.excludedDomains,
      excludedSelectors: this.config.excludedSelectors,
      // Auto-correction config
      autoCorrectEnabled: this.config.autoCorrectEnabled,
      autoCorrectDebounceMs: this.config.autoCorrectDebounceMs,
      autoCorrectMinWordLength: this.config.autoCorrectMinWordLength,
      autoCorrectMaxWordLength: this.config.autoCorrectMaxWordLength,
      autoCorrectLanguage: this.config.autoCorrectLanguage,
      autoCorrectIgnoreList: this.config.autoCorrectIgnoreList,
      autoCorrectPerLanguageEnabled: this.config.autoCorrectPerLanguageEnabled,
      autoCorrectPerSiteDisabled: this.config.autoCorrectPerSiteDisabled,
      personalDictionary: this.config.personalDictionary,
      onInputActivity: (element) => {
        this.handleUserInputActivity(element);
      },
      onInputDebounced: (event) => {
        this.scheduleCorrection(event.element);
      },
      onFieldRemoved: (element) => {
        this.cancelCorrection(element);
      },
      // Auto-correction callback
      onAutoCorrectWord: (event) => {
        this.handleAutoCorrectWord(event);
      },
      onHistoryUndo: (element) => {
        this.handleHistoryUndo(element);
      },
    });
  }

  start(): void {
    this.observer.start();
  }

  stop(): void {
    for (const element of this.observer.getObservedFields()) {
      this.cancelCorrection(element);
    }
    this.observer.stop();
  }

  updateConfig(partial: Partial<CorrectionEngineConfig>): void {
    this.config = {
      ...this.config,
      ...partial,
    };
    this.observer.updateConfig({
      enabled: this.config.enabled,
      debounceMs: this.config.debounceMs,
      minTextLength: this.config.minTextLength,
      hostname: this.config.hostname,
      excludedDomains: this.config.excludedDomains,
      excludedSelectors: this.config.excludedSelectors,
      // Auto-correction config
      autoCorrectEnabled: this.config.autoCorrectEnabled,
      autoCorrectDebounceMs: this.config.autoCorrectDebounceMs,
      autoCorrectMinWordLength: this.config.autoCorrectMinWordLength,
      autoCorrectMaxWordLength: this.config.autoCorrectMaxWordLength,
      autoCorrectLanguage: this.config.autoCorrectLanguage,
      autoCorrectIgnoreList: this.config.autoCorrectIgnoreList,
      autoCorrectPerLanguageEnabled: this.config.autoCorrectPerLanguageEnabled,
      autoCorrectPerSiteDisabled: this.config.autoCorrectPerSiteDisabled,
      personalDictionary: this.config.personalDictionary,
    });

    if (
      !this.config.enabled ||
      isDomainExcluded(this.config.hostname, this.config.excludedDomains)
    ) {
      for (const element of this.observer.getObservedFields()) {
        this.cancelCorrection(element);
      }
    }
  }

  observe(element: HTMLElement): void {
    this.observer.observeElement(element);
  }

  scheduleCorrection(element: HTMLElement): void {
    if (!this.config.enabled) {
      return;
    }

    if (
      !element.isConnected ||
      !isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })
    ) {
      return;
    }

    const currentText = extractFieldText(element);
    if (!isTextEligible(currentText, this.config.minTextLength)) {
      return;
    }

    const state = this.getOrCreateState(element);
    if (state.isApplyingCorrection) {
      return;
    }

    // Avoid redundant requests when the text matches the last processed or applied snapshot.
    if (state.lastProcessedText === currentText) {
      return;
    }

    // Cancel any obsolete in-flight request before issuing the new one.
    if (state.activeRequestId !== null) {
      const obsoleteId = state.activeRequestId;
      state.activeRequestId = null;
      state.activeSnapshot = null;
      void this.transport.cancelCorrection(obsoleteId);
    }

    const requestId = nextRequestId();
    state.activeRequestId = requestId;
    state.activeSnapshot = currentText;

    this.callbacks.onStatusChange?.({ element, status: 'loading' });

    void this.executeCorrection(element, state, requestId, currentText);
  }

  cancelCorrection(element: HTMLElement): void {
    this.observer.cancelPending(element);
    const state = this.fieldStates.get(element);
    if (!state) {
      return;
    }

    if (state.activeRequestId !== null) {
      const requestId = state.activeRequestId;
      state.activeRequestId = null;
      state.activeSnapshot = null;
      void this.transport.cancelCorrection(requestId);
      this.callbacks.onStatusChange?.({ element, status: 'idle' });
    }

    if (state.activeTransformationId !== null) {
      const transformationId = state.activeTransformationId;
      state.activeTransformationId = null;
      void this.transport.cancelCorrection(transformationId);
      this.callbacks.onStatusChange?.({ element, status: 'idle' });
    }

    if (state.pendingSuggestion !== null) {
      state.pendingSuggestion = null;
      this.callbacks.onSuggestionCleared?.(element, 'cancelled');
    }
  }

  applyCorrection(element: HTMLElement, original: string, corrected: string): boolean {
    if (
      !element.isConnected ||
      !isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })
    ) {
      return false;
    }

    const currentText = extractFieldText(element);
    if (currentText !== original) {
      return false;
    }

    if (original === corrected) {
      return false;
    }

    const state = this.getOrCreateState(element);
    const selectionBefore = captureSelection(element);
    const mappedSelection = selectionBefore
      ? mapSelectionSnapshot(selectionBefore, original, corrected)
      : null;

    state.undoStack.push({
      before: original,
      after: corrected,
      selectionBefore,
      timestamp: Date.now(),
    });
    if (state.undoStack.length > this.config.maxUndoEntries) {
      state.undoStack.shift();
    }

    state.isApplyingCorrection = true;
    try {
      this.observer.runWithoutInputTracking(element, () => {
        writeFieldText(element, corrected);
        restoreSelection(element, mappedSelection);
      });
    } finally {
      state.isApplyingCorrection = false;
    }

    state.lastProcessedText = corrected;
    if (state.pendingSuggestion?.originalText === original) {
      state.pendingSuggestion = null;
    }

    return true;
  }

  acceptSuggestion(element: HTMLElement): boolean {
    const state = this.fieldStates.get(element);
    const suggestion = state?.pendingSuggestion;
    if (!state || !suggestion) {
      return false;
    }

    const applied = this.applyCorrection(
      element,
      suggestion.originalText,
      suggestion.correctedText,
    );
    if (!applied) {
      state.pendingSuggestion = null;
      this.callbacks.onSuggestionCleared?.(element, 'invalidated');
      return false;
    }

    this.callbacks.onSuggestionCleared?.(element, 'accepted');
    this.callbacks.onCorrectionApplied?.({
      element,
      originalText: suggestion.originalText,
      correctedText: suggestion.correctedText,
      canUndo: state.undoStack.length > 0,
    });
    return true;
  }

  async requestTransformation(element: HTMLElement, action: TransformAction): Promise<void> {
    if (!element.isConnected || !this.transport.transformText) {
      return;
    }
    const selection = captureSelection(element);
    const fullText = extractFieldText(element);
    const textToTransform =
      selection && selection.start !== selection.end
        ? fullText.slice(selection.start, selection.end)
        : fullText;

    if (!textToTransform.trim()) {
      return;
    }

    const state = this.getOrCreateState(element);
    if (state.activeTransformationId !== null) {
      void this.transport.cancelCorrection(state.activeTransformationId);
    }

    const requestId = nextRequestId();
    state.activeTransformationId = requestId;
    this.callbacks.onStatusChange?.({ element, status: 'loading' });

    try {
      const result = await this.transport.transformText({
        requestId,
        text: textToTransform,
        action,
        language: this.config.language,
        model: this.config.model,
      });

      // Ignore stale responses: a newer transformation or user edit superseded us.
      if (state.activeTransformationId !== requestId) {
        return;
      }
      state.activeTransformationId = null;

      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- element may be detached during async request
      if (!element.isConnected || extractFieldText(element) !== fullText) {
        this.callbacks.onStatusChange?.({ element, status: 'idle' });
        return;
      }

      this.callbacks.onStatusChange?.({ element, status: 'idle' });
      this.callbacks.onTransformationAvailable?.({
        element,
        originalText: textToTransform,
        transformedText: result.transformedText,
        action,
      });
    } catch (error) {
      if (state.activeTransformationId !== requestId) {
        return;
      }
      state.activeTransformationId = null;
      this.callbacks.onStatusChange?.({
        element,
        status: 'error',
        error: serializeError(error),
      });
    }
  }

  applyTransformation(
    element: HTMLElement,
    originalText: string,
    transformedText: string,
  ): boolean {
    if (
      !element.isConnected ||
      !isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })
    ) {
      return false;
    }

    const state = this.getOrCreateState(element);
    const fullText = extractFieldText(element);
    const selection = captureSelection(element);

    let nextFullText: string;
    let selectionAfter: SelectionSnapshot | null = null;
    if (
      selection &&
      selection.start !== selection.end &&
      fullText.slice(selection.start, selection.end) === originalText
    ) {
      // Replace exactly the user's selection and place the caret at its end.
      nextFullText =
        fullText.slice(0, selection.start) + transformedText + fullText.slice(selection.end);
      const caret = selection.start + transformedText.length;
      selectionAfter = {
        start: caret,
        end: caret,
        direction: 'forward',
        isFocused: selection.isFocused,
      };
    } else if (fullText === originalText) {
      nextFullText = transformedText;
      const caret = transformedText.length;
      selectionAfter = selection
        ? { start: caret, end: caret, direction: 'forward', isFocused: selection.isFocused }
        : null;
    } else {
      // Snapshot drifted. Only proceed when the original text occurs exactly
      // once, and replace it by index so model output containing `$&`, `$'`
      // or `$1` is never interpreted as a replacement pattern.
      const firstIndex = fullText.indexOf(originalText);
      if (
        firstIndex === -1 ||
        fullText.indexOf(originalText, firstIndex + originalText.length) !== -1
      ) {
        return false;
      }
      nextFullText =
        fullText.slice(0, firstIndex) +
        transformedText +
        fullText.slice(firstIndex + originalText.length);
      selectionAfter = selection ? mapSelectionSnapshot(selection, fullText, nextFullText) : null;
    }

    if (nextFullText === fullText) {
      return false;
    }

    state.undoStack.push({
      before: fullText,
      after: nextFullText,
      selectionBefore: selection,
      timestamp: Date.now(),
    });
    if (state.undoStack.length > this.config.maxUndoEntries) {
      state.undoStack.shift();
    }

    state.isApplyingCorrection = true;
    try {
      this.observer.runWithoutInputTracking(element, () => {
        writeFieldText(element, nextFullText);
        restoreSelection(element, selectionAfter);
      });
    } finally {
      state.isApplyingCorrection = false;
    }

    state.lastProcessedText = nextFullText;
    state.pendingSuggestion = null;
    this.callbacks.onCorrectionApplied?.({
      element,
      originalText: fullText,
      correctedText: nextFullText,
      canUndo: state.undoStack.length > 0,
    });
    return true;
  }

  rejectSuggestion(element: HTMLElement): boolean {
    const state = this.fieldStates.get(element);
    if (!state?.pendingSuggestion) {
      return false;
    }
    state.lastProcessedText = state.pendingSuggestion.originalText;
    state.pendingSuggestion = null;
    this.callbacks.onSuggestionCleared?.(element, 'rejected');
    return true;
  }

  undoLastCorrection(element: HTMLElement): boolean {
    const state = this.fieldStates.get(element);
    if (!state || state.undoStack.length === 0) {
      return false;
    }

    const entry = state.undoStack[state.undoStack.length - 1];
    if (!entry) {
      return false;
    }

    const currentText = extractFieldText(element);
    if (currentText !== entry.after) {
      return false;
    }

    state.undoStack.pop();
    state.isApplyingCorrection = true;
    try {
      this.observer.runWithoutInputTracking(element, () => {
        writeFieldText(element, entry.before);
        restoreSelection(element, entry.selectionBefore);
      });
    } finally {
      state.isApplyingCorrection = false;
    }

    // Prevent the restored text from immediately triggering another automatic correction.
    state.lastProcessedText = entry.before;
    state.pendingSuggestion = null;
    this.callbacks.onCorrectionUndone?.({
      element,
      restoredText: entry.before,
    });
    return true;
  }

  private async executeCorrection(
    element: EditableFieldElement,
    state: FieldCorrectionState,
    requestId: number,
    snapshot: string,
  ): Promise<void> {
    try {
      const result = await this.transport.requestCorrection({
        requestId,
        text: snapshot,
        language: this.config.language,
        model: this.config.model,
      });

      // Race-condition protection: verify request ID AND live field snapshot before proceeding.
      if (state.activeRequestId !== requestId || state.activeSnapshot !== snapshot) {
        return;
      }

      state.activeRequestId = null;
      state.activeSnapshot = null;

      if (
        !element.isConnected ||
        !isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })
      ) {
        this.callbacks.onStatusChange?.({ element, status: 'idle' });
        return;
      }

      const liveText = extractFieldText(element);
      if (liveText !== snapshot) {
        this.callbacks.onStatusChange?.({ element, status: 'idle' });
        return;
      }

      this.callbacks.onStatusChange?.({ element, status: 'idle' });

      if (!result.changed || result.correctedText === snapshot) {
        state.lastProcessedText = snapshot;
        return;
      }

      if (
        !preservesProtectedTokens(snapshot, result.correctedText, this.config.personalDictionary)
      ) {
        state.lastProcessedText = snapshot;
        return;
      }

      if (this.config.mode === 'automatic') {
        const applied = this.applyCorrection(element, snapshot, result.correctedText);
        if (applied) {
          this.callbacks.onCorrectionApplied?.({
            element,
            originalText: snapshot,
            correctedText: result.correctedText,
            canUndo: state.undoStack.length > 0,
          });
        }
        return;
      }

      const suggestion: PendingSuggestion = {
        requestId,
        originalText: snapshot,
        correctedText: result.correctedText,
        model: result.model,
        createdAt: Date.now(),
      };
      state.pendingSuggestion = suggestion;
      this.callbacks.onSuggestionAvailable?.({ element, suggestion });
    } catch (error) {
      if (state.activeRequestId !== requestId) {
        return;
      }

      state.activeRequestId = null;
      state.activeSnapshot = null;

      const serialized = extractSerializedError(error);
      if (serialized.code === 'ABORTED') {
        this.callbacks.onStatusChange?.({ element, status: 'idle' });
        return;
      }

      this.callbacks.onStatusChange?.({ element, status: 'error', error: serialized });
    }
  }

  // ========== Auto-correction methods ==========

  private handleAutoCorrectWord(event: {
    element: EditableFieldElement;
    word: string;
    startOffset: number;
    endOffset: number;
    language: string;
    isCapitalized: boolean;
    isAllCaps: boolean;
    contextBefore: string;
    contextAfter: string;
  }): void {
    const { element } = event;

    // Check if auto-correction is enabled
    if (!this.config.autoCorrectEnabled) return;

    // A word the user undid must never be corrected again in this session.
    if (this.suppressedWords.has(event.word.toLowerCase())) return;

    // Check if element is eligible
    if (!isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })) return;

    // Skip if already applying correction
    const state = this.getOrCreateState(element);
    if (state.isApplyingCorrection) return;

    // Request auto-correction from transport
    if (!this.transport.requestAutoCorrection) return;

    const requestId = nextRequestId();
    void this.transport
      .requestAutoCorrection({
        requestId,
        word: event.word,
        startOffset: event.startOffset,
        endOffset: event.endOffset,
        language: event.language,
        isCapitalized: event.isCapitalized,
        isAllCaps: event.isAllCaps,
        contextBefore: event.contextBefore,
        contextAfter: event.contextAfter,
        model: this.config.model,
      })
      .then((result) => {
        if (!result.changed || result.confidence < 0.7) return;
        if (!element.isConnected) return;

        const liveText = extractFieldText(element);
        if (liveText.slice(event.startOffset, event.endOffset) !== event.word) {
          return; // Field changed while the request was in flight.
        }

        state.isApplyingCorrection = true;
        try {
          this.observer.runWithoutInputTracking(element, () => {
            replaceWordAtCaret(
              element,
              event.startOffset,
              event.endOffset,
              result.correctedText,
              event.word,
            );
          });
        } finally {
          state.isApplyingCorrection = false;
        }

        this.lastAutoCorrection.set(element, {
          originalWord: event.word,
          correctedWord: result.correctedText,
        });

        this.showAutoCorrectionHighlight(
          element,
          event.startOffset,
          event.startOffset + result.correctedText.length,
        );

        this.callbacks.onAutoCorrectionApplied?.({
          element,
          originalWord: event.word,
          correctedWord: result.correctedText,
          startOffset: event.startOffset,
          endOffset: event.startOffset + result.correctedText.length,
          language: event.language,
          confidence: result.confidence,
          canUndo: true,
        });
      })
      .catch(() => {
        // Silently ignore auto-correction errors; typing must never be blocked.
      });
  }

  private handleHistoryUndo(element: EditableFieldElement): void {
    const last = this.lastAutoCorrection.get(element);
    if (!last) return;
    this.suppressedWords.add(last.originalWord.toLowerCase());
    this.lastAutoCorrection.delete(element);
  }

  private showAutoCorrectionHighlight(
    element: EditableFieldElement,
    startOffset: number,
    endOffset: number,
  ): void {
    if (!this.config.autoCorrectShowHighlight) return;
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      return;
    }
    if (typeof CSS === 'undefined' || typeof Highlight === 'undefined') return;

    const model = buildFieldTextModel(element);
    const start = domPointFromOffset(model, startOffset);
    const end = domPointFromOffset(model, endOffset);

    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);

    const name = 'wa-auto-correction';
    const highlight = new Highlight(range);
    CSS.highlights.set(name, highlight);

    window.setTimeout(() => {
      if (CSS.highlights.get(name) === highlight) {
        CSS.highlights.delete(name);
      }
    }, this.config.highlightDurationMs);
  }

  // ========== Original methods continue ==========

  getPendingSuggestion(element: HTMLElement): PendingSuggestion | null {
    return this.fieldStates.get(element)?.pendingSuggestion ?? null;
  }

  canUndo(element: HTMLElement): boolean {
    const state = this.fieldStates.get(element);
    if (!state || state.undoStack.length === 0) {
      return false;
    }
    const top = state.undoStack[state.undoStack.length - 1];
    return top !== undefined && extractFieldText(element) === top.after;
  }

  private getOrCreateState(element: EditableFieldElement): FieldCorrectionState {
    let state = this.fieldStates.get(element);
    if (!state) {
      state = {
        activeRequestId: null,
        activeTransformationId: null,
        activeSnapshot: null,
        lastProcessedText: null,
        pendingSuggestion: null,
        undoStack: [],
        isApplyingCorrection: false,
      };
      this.fieldStates.set(element, state);
    }
    return state;
  }

  private handleUserInputActivity(element: EditableFieldElement): void {
    const state = this.fieldStates.get(element);
    if (!state || state.isApplyingCorrection) {
      return;
    }

    state.lastProcessedText = null;

    if (state.activeRequestId !== null) {
      const obsoleteId = state.activeRequestId;
      state.activeRequestId = null;
      state.activeSnapshot = null;
      void this.transport.cancelCorrection(obsoleteId);
      this.callbacks.onStatusChange?.({ element, status: 'idle' });
    }

    if (state.activeTransformationId !== null) {
      const obsoleteTransformationId = state.activeTransformationId;
      state.activeTransformationId = null;
      void this.transport.cancelCorrection(obsoleteTransformationId);
      this.callbacks.onStatusChange?.({ element, status: 'idle' });
    }

    if (state.pendingSuggestion !== null) {
      state.pendingSuggestion = null;
      this.callbacks.onSuggestionCleared?.(element, 'user-edited');
    }
  }
}
// ========== End of WritingCorrectionEngine class ==========

function extractSerializedError(error: unknown): SerializedError {
  if (
    typeof error === 'object' &&
    error !== null &&
    'serializedError' in error &&
    typeof (error as { serializedError?: unknown }).serializedError === 'object'
  ) {
    return (error as { serializedError: SerializedError }).serializedError;
  }
  return serializeError(error);
}
