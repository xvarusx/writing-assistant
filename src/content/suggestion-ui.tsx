import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { createShadowSurface, type ShadowSurface } from '../lib/shadow-root.ts';
import {
  SuggestionView,
  type ErrorLanguage,
  type ErrorRetryState,
  type ImprovementState,
  type PendingTransformation,
  type SuggestionKind,
  type TranslationState,
} from './ui/suggestion-view.tsx';
import {
  QuickActionsMenu,
  type QuickActionId,
  type QuickActionItemState,
} from './ui/quick-actions-menu.tsx';
import { CustomPromptInput } from './ui/custom-prompt-input.tsx';
import { ResultPopover, type ResultActionType } from './ui/result-popover.tsx';
import type { EditableFieldElement } from './field-detector.ts';
import type { PendingSuggestion } from './correction-engine.ts';
import type {
  ActionContext,
  ResultError,
  RewriteOptionId,
  SavedPromptTemplate,
  SerializedError,
  LanguageCode,
} from '../shared/types.ts';
import type { TransformAction } from '../prompts/rewriting.ts';
import {
  computePanelPlacement,
  PANEL_GAP,
  VIEWPORT_PADDING,
  type PanelPlacementInput,
  type PlacementSide,
} from './panel-placement.ts';
import { readFieldText } from './field-text.ts';
import { captureSelection } from './cursor-manager.ts';
import { nextRequestId } from '../shared/request-id.ts';

export type { PendingTransformation } from './ui/suggestion-view.tsx';

/** A single action the content script should run against the background worker. */
export interface ActionRunRequest {
  action: ResultActionType;
  requestId: number;
  context: ActionContext;
}

export interface SuggestionUIOptions {
  onAccept: (element: EditableFieldElement) => void;
  onReject: (element: EditableFieldElement) => void;
  onRetry?: (element: EditableFieldElement) => void;
  onUndo?: (element: EditableFieldElement) => void;
  onCancel?: (element: EditableFieldElement) => void;
  onTransform?: (element: EditableFieldElement, action: TransformAction) => void;
  onAcceptTransformation?: (
    element: EditableFieldElement,
    originalText: string,
    transformedText: string,
  ) => void;
  // Legacy translation/improvement suggestion callbacks (kept for the
  // correction-engine surfaces; the icon flow now uses quick actions).
  onReplaceTranslation?: (
    element: EditableFieldElement,
    text: string,
    originalText: string,
  ) => boolean;
  onCopyTranslation?: (text: string) => void;
  onRegenerateTranslation?: (element: EditableFieldElement) => void;
  onReplaceImprovement?: (
    element: EditableFieldElement,
    text: string,
    originalText: string,
  ) => boolean;
  onCopyImprovement?: (text: string) => void;
  onRegenerateImprovement?: (element: EditableFieldElement) => void;
  onRetrySuggestions?: (element: EditableFieldElement, language?: ErrorLanguage) => void;
  onDismiss?: (element: EditableFieldElement) => void;
  onFixSpelling?: (element: EditableFieldElement) => void;
  onDraftEmail?: (element: EditableFieldElement) => void;
  /** Viewport-relative rect of the assistant icon, used to anchor surfaces. */
  getIconRect?: () => DOMRect | null;

  // Quick Actions Menu callbacks
  onRunAction?: (element: EditableFieldElement, request: ActionRunRequest) => void;
  onCancelAction?: (requestId: number) => void;
  onReplaceResult?: (
    element: EditableFieldElement,
    text: string,
    expectedOriginalText: string,
  ) => boolean;
  onCopyResult?: (text: string) => void;
  onSavePromptTemplate?: (name: string, instruction: string) => void;
  onDeletePromptTemplate?: (id: string) => void;
  onRewriteOptionChange?: (option: RewriteOptionId) => void;
  /** Resolves the default Translate target from the user's settings. */
  resolveTargetLanguage?: (sourceText: string) => LanguageCode;
}

const MAX_ACTION_TEXT_LENGTH = 5000;

/**
 * Owns the in-page surfaces: the correction suggestion card, the quick-actions
 * menu, the custom-prompt dialog and the shared result popover.
 */
export class SuggestionUI {
  private readonly options: SuggestionUIOptions;
  private host: HTMLElement | null = null;
  private surface: ShadowSurface | null = null;
  private container: HTMLElement | null = null;
  private reactRoot: Root | null = null;

  private activeElement: EditableFieldElement | null = null;
  private currentSuggestion: PendingSuggestion | null = null;
  private currentTransformation: PendingTransformation | null = null;
  private currentStatus: 'idle' | 'loading' | 'error' = 'idle';
  private loadingLabel = 'Checking...';
  private currentError: SerializedError | null = null;
  private errorRetryState: ErrorRetryState = 'idle';
  private errorLanguage: ErrorLanguage | null = null;
  private undoVisible = false;
  private isPopoverOpen = false;
  private isMenuOpen = false;
  private moreActionsOpen = false;
  private listenersAttached = false;

  private currentTranslation: TranslationState | null = null;
  private currentImprovement: ImprovementState | null = null;

  /** Plain informational message shown inside the legacy popover. */
  private notice: string | null = null;

  private panelFocused = false;

  // Placement state
  private stickySide: PlacementSide | null = null;
  private errorSide: PlacementSide | null = null;
  private errorPositionRun = 0;
  private positionedElement: EditableFieldElement | null = null;
  private panelWrapper: HTMLElement | null = null;
  private fieldResizeObserver: ResizeObserver | null = null;
  private wrapperResizeObserver: ResizeObserver | null = null;
  private frameId: number | null = null;
  private visualViewport: VisualViewport | null = null;
  private isDestroyed = false;

  // Quick Actions Menu state
  private menuState: {
    isOpen: boolean;
    itemStates: QuickActionItemState[];
    anchorRect: DOMRect | null;
  } = {
    isOpen: false,
    itemStates: [],
    anchorRect: null,
  };

  private rewriteSubmenuState: {
    lastUsedOption: RewriteOptionId;
  } = {
    lastUsedOption: 'improve_clarity',
  };

  private customPromptState: {
    isOpen: boolean;
    instructionText: string;
  } = {
    isOpen: false,
    instructionText: '',
  };

  private promptTemplates: SavedPromptTemplate[] = [];

  private resultPopoverState: {
    isOpen: boolean;
    actionType: ResultActionType;
    actionContext: ActionContext;
    streaming: boolean;
    partialResult: string;
    completeResult: string | null;
    error: ResultError | null;
    interrupted: boolean;
  } = {
    isOpen: false,
    actionType: 'summarize',
    actionContext: {
      sourceText: '',
      sourceField: null,
      fieldIsEditable: false,
      hasSelection: false,
      truncated: false,
    },
    streaming: false,
    partialResult: '',
    completeResult: null,
    error: null,
    interrupted: false,
  };

  private activeRequestId: number | null = null;

  /** Icon rect captured when the result popover opens (menu state is cleared). */
  private resultAnchorRect: DOMRect | null = null;

  constructor(options: SuggestionUIOptions) {
    this.options = options;
  }

  // ===== Legacy correction surfaces =====

  showLoading(element: EditableFieldElement, label = 'Checking...'): void {
    this.resetNewSurfaces();
    this.currentStatus = 'loading';
    this.loadingLabel = label;
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.undoVisible = false;
    this.present(element);
  }

  showError(element: EditableFieldElement, error?: SerializedError): void {
    const sameField = this.activeElement === element;
    const wasRetrying = sameField && this.errorRetryState === 'loading';
    this.resetNewSurfaces();
    this.currentStatus = 'error';
    this.currentError = error ?? null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.undoVisible = false;
    this.errorRetryState = wasRetrying && error?.code === 'INVALID_INPUT' ? 'failed' : 'idle';
    if (!sameField) {
      this.errorLanguage = null;
    }
    this.isPopoverOpen = true;
    this.present(element);
  }

  showSuggestion(element: EditableFieldElement, suggestion: PendingSuggestion): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = suggestion;
    this.currentTransformation = null;
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  showTransformation(
    element: EditableFieldElement,
    originalText: string,
    transformedText: string,
    action: TransformAction,
  ): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = { originalText, transformedText, action };
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  hideLoading(element?: EditableFieldElement): void {
    if (element && element !== this.activeElement) {
      return;
    }
    if (this.currentStatus !== 'loading') {
      return;
    }
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.isPopoverOpen = false;
    this.hideContainerIfIdle();
  }

  showUndo(element: EditableFieldElement): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.undoVisible = true;
    this.isPopoverOpen = false;
    this.isMenuOpen = false;
    this.present(element);
  }

  /** Open the quick-actions menu (Alt+Shift+W shortcut). */
  showAssistant(element: EditableFieldElement): void {
    this.showMenu(element);
  }

  showSuggestionsLoading(
    element: EditableFieldElement,
    types: { translation: boolean; improvement: boolean },
  ): void {
    this.resetNewSurfaces();
    this.currentStatus = 'loading';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentTranslation = types.translation
      ? {
          originalText: '',
          translatedText: '',
          sourceLanguage: 'en',
          targetLanguage: 'fr',
          status: 'loading',
        }
      : null;
    this.currentImprovement = types.improvement
      ? { originalText: '', improvedText: '', language: 'en', status: 'loading' }
      : null;
    this.notice = null;
    this.moreActionsOpen = false;
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  /** Empty fields now open the menu with only Custom Prompt enabled. */
  showEmpty(element: EditableFieldElement): void {
    this.showMenu(element);
  }

  /** Show length limit state (text too long). */
  showLengthLimit(element: EditableFieldElement): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentTranslation = null;
    this.currentImprovement = null;
    this.notice = 'This text is too long. Select a portion of it and try again.';
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  showSuggestions(
    element: EditableFieldElement,
    suggestions: {
      translation: {
        originalText: string;
        translatedText: string;
        sourceLanguage: 'en' | 'fr';
        targetLanguage: 'en' | 'fr';
      };
      improvement: {
        originalText: string;
        improvedText: string;
        language: 'en' | 'fr';
      };
    },
  ): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentTranslation = { ...suggestions.translation, status: 'complete' };
    this.currentImprovement = { ...suggestions.improvement, status: 'complete' };
    this.notice = null;
    this.moreActionsOpen = false;
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  showTranslationLoading(element: EditableFieldElement): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentTranslation = {
      originalText: '',
      translatedText: '',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
      status: 'loading',
    };
    this.notice = null;
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  showTranslation(
    element: EditableFieldElement,
    translation: Omit<TranslationState, 'status'>,
  ): void {
    this.currentTranslation = { ...translation, status: 'complete' };
    this.currentStatus = 'idle';
    this.currentError = null;
    this.notice = null;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  showImprovementLoading(element: EditableFieldElement): void {
    this.resetNewSurfaces();
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentImprovement = {
      originalText: '',
      improvedText: '',
      language: 'en',
      status: 'loading',
    };
    this.notice = null;
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  showImprovement(
    element: EditableFieldElement,
    improvement: Omit<ImprovementState, 'status'>,
  ): void {
    this.currentImprovement = { ...improvement, status: 'complete' };
    this.currentStatus = 'idle';
    this.currentError = null;
    this.notice = null;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.present(element);
  }

  isPanelFocused(): boolean {
    return this.panelFocused;
  }

  isOpen(): boolean {
    return (
      this.isPopoverOpen ||
      this.menuState.isOpen ||
      this.customPromptState.isOpen ||
      this.resultPopoverState.isOpen
    );
  }

  /** Whether the visible surface is the legacy error card. */
  isErrorOpen(): boolean {
    return this.currentStatus === 'error' && this.activeElement !== null;
  }

  /** Whether the given node lives inside the assistant panel's shadow tree. */
  contains(node: Node | null): boolean {
    if (!node) {
      return false;
    }
    if (this.container?.contains(node)) {
      return true;
    }
    const root = this.container?.getRootNode();
    return root instanceof ShadowRoot && root.host === node;
  }

  dismiss(): void {
    const element = this.activeElement;
    this.clear();
    if (element) {
      this.options.onDismiss?.(element);
    }
  }

  clear(element?: EditableFieldElement): void {
    if (element && element !== this.activeElement) {
      return;
    }
    this.resetLegacyState();
    this.resetNewSurfaces();
    this.cancelActiveRequest();
    this.activeElement = null;
    this.errorPositionRun += 1;
    this.cleanupObservers();
    this.stickySide = null;
    this.errorSide = null;
    this.positionedElement = null;
    this.hideContainerIfIdle();
  }

  destroy(): void {
    this.isDestroyed = true;
    this.errorPositionRun += 1;
    if (this.listenersAttached) {
      window.removeEventListener('scroll', this.handleWindowScrollOrResize, true);
      window.removeEventListener('resize', this.handleWindowScrollOrResize);
      if (this.visualViewport) {
        this.visualViewport.removeEventListener('resize', this.handleVisualViewportResize);
      }
      document.removeEventListener('keydown', this.handleKeyDown, true);
      document.removeEventListener('mousedown', this.handleOutsideClick, true);
      document.removeEventListener('focusout', this.handleFocusOut, true);
      this.listenersAttached = false;
    }
    this.cleanupObservers();
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.reactRoot?.unmount();
    this.reactRoot = null;
    this.surface?.destroy();
    this.surface = null;
    this.host = null;
    this.container = null;
    this.panelWrapper = null;
  }

  // ===== Quick Actions Menu =====

  showMenu(element: EditableFieldElement): void {
    // Rapid double-clicks must not stack menus.
    if (this.menuState.isOpen) {
      return;
    }
    this.resetLegacyState();
    this.hideCustomPrompt();
    this.hideResultPopover();
    this.activeElement = element;
    const context = this.resolveActionContext();
    this.menuState = {
      isOpen: true,
      itemStates: this.computeMenuItemStates(context),
      anchorRect: this.options.getIconRect?.() ?? null,
    };
    this.present(element);
  }

  hideMenu(): void {
    this.menuState = { isOpen: false, itemStates: [], anchorRect: null };
    this.hideContainerIfIdle();
    this.render();
  }

  hideRewriteSubmenu(): void {
    // The sub-menu is owned by QuickActionsMenu; kept for API completeness.
  }

  showCustomPrompt(): void {
    this.hideMenu();
    this.hideResultPopover();
    this.resetLegacyState();
    this.customPromptState = { isOpen: true, instructionText: '' };
    if (this.activeElement) {
      this.present(this.activeElement);
    }
  }

  hideCustomPrompt(): void {
    if (!this.customPromptState.isOpen) {
      return;
    }
    this.customPromptState = { isOpen: false, instructionText: '' };
    this.hideContainerIfIdle();
    this.render();
  }

  setTemplates(templates: SavedPromptTemplate[]): void {
    this.promptTemplates = templates;
    if (this.customPromptState.isOpen) {
      this.render();
    }
  }

  setLastRewriteOption(option: RewriteOptionId): void {
    this.rewriteSubmenuState.lastUsedOption = option;
    if (this.menuState.isOpen) {
      this.render();
    }
  }

  private handleMenuItemSelect(id: QuickActionId): void {
    switch (id) {
      case 'summarize':
        this.startAction('summarize');
        return;
      case 'explain':
        this.startAction('explain');
        return;
      case 'translate':
        this.startAction('translate');
        return;
      case 'rewrite':
        // The Rewrite row opens the sub-menu; the parent handles that itself.
        return;
      case 'custom_prompt':
        this.showCustomPrompt();
        return;
    }
  }

  private handleRewriteVariant(variant: RewriteOptionId): void {
    this.rewriteSubmenuState.lastUsedOption = variant;
    this.options.onRewriteOptionChange?.(variant);
    this.startAction('rewrite', { variant });
  }

  private handleCustomPromptRun(instruction: string): void {
    this.startAction('custom_prompt', { instruction });
  }

  private handleCustomPromptSave(name: string, instruction: string): void {
    this.options.onSavePromptTemplate?.(name, instruction);
  }

  private handleCustomPromptDelete(id: string): void {
    this.options.onDeletePromptTemplate?.(id);
  }

  /** Start an action, show the result popover and ask the host to run it. */
  private startAction(
    action: ResultActionType,
    extra: { instruction?: string; variant?: RewriteOptionId } = {},
  ): void {
    const element = this.activeElement;
    if (!element) {
      return;
    }

    const context = this.resolveActionContext();
    if (action !== 'custom_prompt' && context.sourceText.trim().length === 0) {
      return;
    }
    if (action === 'translate') {
      context.selectedLanguage =
        this.options.resolveTargetLanguage?.(context.sourceText) ?? 'en';
    }
    if (action === 'rewrite') {
      context.rewriteVariant = extra.variant ?? this.rewriteSubmenuState.lastUsedOption;
    }
    if (action === 'custom_prompt') {
      context.customInstruction = extra.instruction ?? '';
    }

    this.cancelActiveRequest();
    const requestId = nextRequestId();
    this.activeRequestId = requestId;

    const anchorRect = this.menuState.anchorRect ?? this.options.getIconRect?.() ?? null;
    this.resultAnchorRect = anchorRect;

    this.hideMenu();
    this.hideCustomPrompt();
    this.resetLegacyState();
    this.resultPopoverState = {
      isOpen: true,
      actionType: action,
      actionContext: context,
      streaming: true,
      partialResult: '',
      completeResult: null,
      error: null,
      interrupted: false,
    };
    this.present(element);
    this.options.onRunAction?.(element, { action, requestId, context });
  }

  // ===== Result popover =====

  appendResultChunk(requestId: number, chunk: string): void {
    if (requestId !== this.activeRequestId) {
      return;
    }
    this.resultPopoverState.partialResult += chunk;
    this.render();
  }

  completeResult(requestId: number, text: string): void {
    if (requestId !== this.activeRequestId) {
      return;
    }
    this.resultPopoverState.streaming = false;
    this.resultPopoverState.partialResult = '';
    this.resultPopoverState.completeResult = text;
    this.activeRequestId = null;
    this.render();
  }

  failResult(requestId: number, error: ResultError): void {
    if (requestId !== this.activeRequestId) {
      return;
    }
    this.resultPopoverState.streaming = false;
    this.resultPopoverState.error = error;
    this.activeRequestId = null;
    this.render();
  }

  private handleStopStreaming(): void {
    this.cancelActiveRequest();
    this.resultPopoverState.streaming = false;
    this.resultPopoverState.interrupted = true;
    this.render();
  }

  private handleCopyResult(): void {
    const text = this.resultPopoverState.streaming
      ? this.resultPopoverState.partialResult
      : (this.resultPopoverState.completeResult ?? this.resultPopoverState.partialResult);
    if (text.length === 0) {
      return;
    }
    if (this.options.onCopyResult) {
      this.options.onCopyResult(text);
      return;
    }
    try {
      void navigator.clipboard.writeText(text).catch(() => undefined);
    } catch {
      // Clipboard API unavailable; ignore.
    }
  }

  private handleRetryResult(): void {
    const element = this.activeElement;
    if (!element) {
      return;
    }
    const { actionType, actionContext } = this.resultPopoverState;
    this.cancelActiveRequest();
    const requestId = nextRequestId();
    this.activeRequestId = requestId;
    this.resultPopoverState.streaming = true;
    this.resultPopoverState.partialResult = '';
    this.resultPopoverState.completeResult = null;
    this.resultPopoverState.error = null;
    this.resultPopoverState.interrupted = false;
    this.render();
    this.options.onRunAction?.(element, { action: actionType, requestId, context: actionContext });
  }

  private handleReplaceResult(): void {
    const { actionContext, completeResult } = this.resultPopoverState;
    if (completeResult === null || actionContext.sourceField === null) {
      return;
    }
    const replaced =
      this.options.onReplaceResult?.(
        actionContext.sourceField,
        completeResult,
        actionContext.sourceText,
      ) ?? false;
    if (replaced) {
      this.handleCloseResult();
    }
  }

  private handleCloseResult(): void {
    const field = this.resultPopoverState.actionContext.sourceField;
    this.hideResultPopover();
    if (field instanceof HTMLElement) {
      field.focus({ preventScroll: true });
    }
  }

  private handleLanguageChange(language: LanguageCode): void {
    this.resultPopoverState.actionContext = {
      ...this.resultPopoverState.actionContext,
      selectedLanguage: language,
    };
    this.render();
  }

  hideResultPopover(): void {
    if (!this.resultPopoverState.isOpen) {
      return;
    }
    this.resultPopoverState = {
      isOpen: false,
      actionType: 'summarize',
      actionContext: {
        sourceText: '',
        sourceField: null,
        fieldIsEditable: false,
        hasSelection: false,
        truncated: false,
      },
      streaming: false,
      partialResult: '',
      completeResult: null,
      error: null,
      interrupted: false,
    };
    this.cancelActiveRequest();
    this.resultAnchorRect = null;
    this.hideContainerIfIdle();
    this.render();
  }

  /** Cancel the in-flight action and tell the background worker to abort it. */
  cancelActiveRequest(): void {
    if (this.activeRequestId === null) {
      return;
    }
    this.options.onCancelAction?.(this.activeRequestId);
    this.activeRequestId = null;
  }

  // ===== Action context =====

  private resolveActionContext(): ActionContext {
    if (!this.activeElement) {
      return {
        sourceText: '',
        sourceField: null,
        fieldIsEditable: false,
        hasSelection: false,
        truncated: false,
      };
    }

    const fieldText = readFieldText(this.activeElement);
    const selection = captureSelection(this.activeElement);
    const hasSelection = selection !== null && selection.end > selection.start;
    const selectedText = hasSelection ? fieldText.slice(selection.start, selection.end) : '';
    const sourceText = hasSelection ? selectedText : fieldText;
    const truncated = sourceText.length > MAX_ACTION_TEXT_LENGTH;
    const finalText = truncated ? sourceText.slice(0, MAX_ACTION_TEXT_LENGTH) : sourceText;

    const fieldIsEditable =
      this.activeElement.tagName === 'TEXTAREA' ||
      this.activeElement.tagName === 'INPUT' ||
      (this.activeElement instanceof HTMLElement &&
        this.activeElement.getAttribute('contenteditable') === 'true');

    return {
      sourceText: finalText,
      sourceField: this.activeElement,
      fieldIsEditable,
      hasSelection,
      truncated,
    };
  }

  private computeMenuItemStates(context: ActionContext): QuickActionItemState[] {
    const hasText = context.sourceText.trim().length > 0;
    const disabledReason = hasText ? undefined : 'Select or type text first';
    const disabled = disabledReason === undefined ? {} : { disabledReason };

    return [
      { id: 'summarize', enabled: hasText, ...disabled },
      { id: 'explain', enabled: hasText, ...disabled },
      { id: 'translate', enabled: hasText, ...disabled },
      { id: 'rewrite', enabled: hasText, ...disabled },
      { id: 'custom_prompt', enabled: true },
    ];
  }

  // ===== Mounting, positioning and rendering =====

  private resetLegacyState(): void {
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentTranslation = null;
    this.currentImprovement = null;
    this.notice = null;
    this.undoVisible = false;
    this.isPopoverOpen = false;
    this.isMenuOpen = false;
    this.moreActionsOpen = false;
  }

  private resetNewSurfaces(): void {
    this.cancelActiveRequest();
    this.menuState = { isOpen: false, itemStates: [], anchorRect: null };
    this.customPromptState = { isOpen: false, instructionText: '' };
    this.resultPopoverState = {
      isOpen: false,
      actionType: 'summarize',
      actionContext: {
        sourceText: '',
        sourceField: null,
        fieldIsEditable: false,
        hasSelection: false,
        truncated: false,
      },
      streaming: false,
      partialResult: '',
      completeResult: null,
      error: null,
      interrupted: false,
    };
    this.activeRequestId = null;
    this.resultAnchorRect = null;
  }

  private hasNewSurface(): boolean {
    return (
      this.menuState.isOpen || this.customPromptState.isOpen || this.resultPopoverState.isOpen
    );
  }

  private hasLegacyState(): boolean {
    return (
      this.currentStatus !== 'idle' ||
      this.currentSuggestion !== null ||
      this.currentTransformation !== null ||
      this.currentTranslation !== null ||
      this.currentImprovement !== null ||
      this.notice !== null ||
      this.undoVisible ||
      this.isMenuOpen
    );
  }

  private present(element: EditableFieldElement): void {
    this.activeElement = element;
    this.ensureMounted();
    if (!this.container) {
      return;
    }
    this.container.style.display = 'block';
    if (this.hasNewSurface()) {
      // New surfaces use viewport-fixed children, so neutralise the legacy
      // panel placement left behind by a previous correction card.
      this.container.style.left = '0px';
      this.container.style.top = '0px';
      this.container.style.width = 'auto';
      this.container.style.maxHeight = '';
      this.container.style.overflowY = 'visible';
    }
    this.render();
    if (!this.hasNewSurface()) {
      this.updatePosition();
    }
    this.schedulePositionUpdate();
  }

  private hideContainerIfIdle(): void {
    if (this.hasNewSurface() || this.hasLegacyState()) {
      return;
    }
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  private ensureMounted(): void {
    if (this.host && this.surface && document.body.contains(this.host)) {
      return;
    }

    const host = document.createElement('div');
    host.className = 'local-writing-assistant-host';
    host.style.position = 'absolute';
    host.style.top = '0';
    host.style.left = '0';
    host.style.width = '0';
    host.style.height = '0';
    host.style.zIndex = '2147483647';

    this.surface = createShadowSurface({ host, className: 'lwa-container' });
    this.host = host;
    this.container = this.surface.container;
    this.container.style.position = 'fixed';
    this.container.style.maxWidth = 'calc(100vw - 20px)';
    this.container.style.display = 'none';
    this.container.style.zIndex = '2147483647';
    this.container.style.pointerEvents = 'auto';

    this.panelWrapper = document.createElement('div');
    this.panelWrapper.style.width = '100%';
    this.container.appendChild(this.panelWrapper);

    this.container.addEventListener('mousedown', (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-allow-mousedown]')) {
        return;
      }
      event.preventDefault();
    });
    this.container.addEventListener('focusin', () => {
      this.panelFocused = true;
    });
    this.container.addEventListener('focusout', () => {
      this.panelFocused = false;
    });

    this.reactRoot = createRoot(this.panelWrapper);

    if (!this.listenersAttached) {
      window.addEventListener('scroll', this.handleWindowScrollOrResize, true);
      window.addEventListener('resize', this.handleWindowScrollOrResize);
      this.visualViewport = window.visualViewport ?? null;
      if (this.visualViewport) {
        this.visualViewport.addEventListener('resize', this.handleVisualViewportResize);
      }
      document.addEventListener('keydown', this.handleKeyDown, true);
      document.addEventListener('mousedown', this.handleOutsideClick, true);
      document.addEventListener('focusout', this.handleFocusOut, true);
      this.listenersAttached = true;
    }
  }

  private render(): void {
    if (!this.reactRoot) {
      return;
    }
    const root = this.reactRoot;
    const showLegacy =
      !this.hasNewSurface() && this.hasLegacyState();

    flushSync(() => {
      root.render(
        <>
          {this.menuState.isOpen ? (
            <QuickActionsMenu
              isOpen={this.menuState.isOpen}
              anchorRect={this.menuState.anchorRect}
              itemStates={this.menuState.itemStates}
              lastRewriteOption={this.rewriteSubmenuState.lastUsedOption}
              onSelect={this.handleMenuItemSelect.bind(this)}
              onSelectRewrite={this.handleRewriteVariant.bind(this)}
              onClose={this.hideMenu.bind(this)}
            />
          ) : null}

          {this.customPromptState.isOpen ? (
            <CustomPromptInput
              isOpen={this.customPromptState.isOpen}
              templates={this.promptTemplates}
              instructionText={this.customPromptState.instructionText}
              onInstructionChange={(text) => {
                this.customPromptState.instructionText = text;
                this.render();
              }}
              onRun={this.handleCustomPromptRun.bind(this)}
              onSave={this.handleCustomPromptSave.bind(this)}
              onDelete={this.handleCustomPromptDelete.bind(this)}
              onClose={this.hideCustomPrompt.bind(this)}
            />
          ) : null}

          {this.resultPopoverState.isOpen ? (
            <ResultPopover
              isOpen={this.resultPopoverState.isOpen}
              anchorRect={this.resultAnchorRect}
              actionType={this.resultPopoverState.actionType}
              actionContext={this.resultPopoverState.actionContext}
              streaming={this.resultPopoverState.streaming}
              partialResult={this.resultPopoverState.partialResult}
              completeResult={this.resultPopoverState.completeResult}
              error={this.resultPopoverState.error}
              interrupted={this.resultPopoverState.interrupted}
              onCopy={this.handleCopyResult.bind(this)}
              onRetry={this.handleRetryResult.bind(this)}
              onReplace={this.handleReplaceResult.bind(this)}
              onStop={this.handleStopStreaming.bind(this)}
              onClose={this.handleCloseResult.bind(this)}
              onLanguageChange={this.handleLanguageChange.bind(this)}
            />
          ) : null}

          {showLegacy ? (
            <SuggestionView
              status={this.currentStatus}
              loadingLabel={this.loadingLabel}
              error={this.currentError}
              errorRetryState={this.errorRetryState}
              errorLanguage={this.errorLanguage}
              notice={this.notice}
              suggestion={this.currentSuggestion}
              transformation={this.currentTransformation}
              translation={this.currentTranslation}
              improvement={this.currentImprovement}
              undoVisible={this.undoVisible}
              isPopoverOpen={this.isPopoverOpen}
              isMenuOpen={this.isMenuOpen}
              moreActionsOpen={this.moreActionsOpen}
              onTogglePopover={() => {
                this.isPopoverOpen = !this.isPopoverOpen;
                this.isMenuOpen = false;
                this.render();
              }}
              onToggleMenu={() => {
                this.isMenuOpen = !this.isMenuOpen;
                this.isPopoverOpen = false;
                this.render();
              }}
              onToggleMoreActions={() => {
                this.moreActionsOpen = !this.moreActionsOpen;
                this.render();
              }}
              onUndo={() => {
                if (this.activeElement) {
                  this.options.onUndo?.(this.activeElement);
                }
                this.clear();
              }}
              onAccept={() => {
                if (this.activeElement) {
                  this.options.onAccept(this.activeElement);
                }
                this.clear();
              }}
              onReject={() => {
                if (this.activeElement) {
                  this.options.onReject(this.activeElement);
                }
                this.clear();
              }}
              onApplyTransformation={() => {
                if (this.activeElement && this.currentTransformation) {
                  this.options.onAcceptTransformation?.(
                    this.activeElement,
                    this.currentTransformation.originalText,
                    this.currentTransformation.transformedText,
                  );
                }
                this.clear();
              }}
              onDiscardTransformation={() => {
                this.clear();
              }}
              onRetry={this.retryError.bind(this)}
              onSelectErrorLanguage={this.setErrorLanguage.bind(this)}
              onDismiss={this.dismiss.bind(this)}
              onTransform={(action) => {
                if (this.activeElement) {
                  this.options.onTransform?.(this.activeElement, action);
                }
              }}
              onReplace={this.replaceSuggestion.bind(this)}
              onCopy={this.copySuggestion.bind(this)}
              onRegenerate={(kind) => {
                if (!this.activeElement) {
                  return;
                }
                if (kind === 'translation') {
                  this.options.onRegenerateTranslation?.(this.activeElement);
                } else {
                  this.options.onRegenerateImprovement?.(this.activeElement);
                }
              }}
              onFixSpelling={() => {
                if (this.activeElement) {
                  this.options.onFixSpelling?.(this.activeElement);
                }
              }}
              onDraftEmail={() => {
                if (this.activeElement) {
                  this.options.onDraftEmail?.(this.activeElement);
                }
              }}
            />
          ) : null}
        </>,
      );
    });
  }

  private schedulePositionUpdate(): void {
    if (this.frameId !== null || this.isDestroyed || this.hasNewSurface()) {
      return;
    }
    this.frameId = requestAnimationFrame(() => {
      this.frameId = null;
      if (!this.isDestroyed) {
        this.updatePosition();
      }
    });
  }

  private updatePosition(): void {
    if (this.hasNewSurface()) {
      return;
    }
    if (!this.container || !this.activeElement || !this.activeElement.isConnected) {
      return;
    }

    const rect = this.activeElement.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (this.container.style.display === 'none') {
      this.container.style.display = 'block';
    }

    if (this.currentStatus === 'error') {
      this.container.style.width = `${String(Math.min(320, Math.max(0, viewportWidth - 2 * VIEWPORT_PADDING)))}px`;
      this.container.style.maxHeight = '';
      this.container.style.overflowY = 'visible';
      if (this.activeElement !== this.positionedElement) {
        this.errorSide = null;
        this.stickySide = null;
        this.positionedElement = this.activeElement;
      }
      this.setupObservers();
      void this.updateErrorPosition();
      return;
    }

    const panelWidth = this.panelWrapper ? this.panelWrapper.getBoundingClientRect().width : 0;
    const panelHeight = this.panelWrapper ? this.panelWrapper.getBoundingClientRect().height : 0;

    const input: PanelPlacementInput = {
      fieldRect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left },
      panelSize: { width: panelWidth, height: panelHeight },
      viewport: { width: viewportWidth, height: viewportHeight },
      stickySide: this.stickySide,
    };

    const placement = computePanelPlacement(input);

    this.container.style.left = `${String(placement.left)}px`;
    this.container.style.top = `${String(placement.top)}px`;
    this.container.style.width = `${String(placement.width)}px`;
    this.container.style.maxHeight = `${String(placement.maxHeight)}px`;
    this.container.style.overflowY = placement.constrained ? 'auto' : 'visible';

    if (this.activeElement !== this.positionedElement) {
      this.stickySide = null;
      this.positionedElement = this.activeElement;
    }
    if (this.stickySide !== placement.side) {
      this.stickySide = placement.side;
    }

    this.setupObservers();
  }

  private async updateErrorPosition(): Promise<void> {
    const reference = this.activeElement;
    const floating = this.container;
    if (
      !reference ||
      !floating ||
      !reference.isConnected ||
      this.currentStatus !== 'error'
    ) {
      return;
    }

    const run = ++this.errorPositionRun;
    const preferredSide: PlacementSide = this.errorSide ?? 'below';
    const placement = preferredSide === 'above' ? 'top-end' : 'bottom-end';
    const opposite = preferredSide === 'above' ? 'bottom-end' : 'top-end';

    const result = await computePosition(reference, floating, {
      placement,
      strategy: 'fixed',
      middleware: [
        offset(PANEL_GAP),
        flip({ padding: VIEWPORT_PADDING, fallbackPlacements: [opposite] }),
        shift({ padding: VIEWPORT_PADDING, crossAxis: true }),
        size({
          padding: VIEWPORT_PADDING,
          apply({ availableHeight, elements }) {
            const naturalHeight = elements.floating.scrollHeight;
            const constrained = naturalHeight > availableHeight;
            elements.floating.style.maxHeight = constrained
              ? `${String(Math.max(0, availableHeight))}px`
              : '';
            elements.floating.style.overflowY = constrained ? 'auto' : 'visible';
          },
        }),
      ],
    });

    if (
      run !== this.errorPositionRun ||
      this.activeElement !== reference
    ) {
      return;
    }

    floating.style.left = `${String(result.x)}px`;
    floating.style.top = `${String(result.y)}px`;

    const resolvedSide: PlacementSide = result.placement.startsWith('top') ? 'above' : 'below';
    this.errorSide = resolvedSide;
    this.positionErrorArrow(result.x, resolvedSide);
  }

  private positionErrorArrow(floatingX: number, side: PlacementSide): void {
    const arrow = this.container?.querySelector<SVGElement>('[data-slot="error-arrow"]');
    if (!arrow || !this.container || !this.activeElement) {
      return;
    }

    const fieldRect = this.activeElement.getBoundingClientRect();
    const iconRect = this.options.getIconRect?.() ?? null;
    const iconCenterX = iconRect
      ? iconRect.left + iconRect.width / 2
      : fieldRect.right - 18;
    const cardWidth = this.container.getBoundingClientRect().width;
    const arrowLeft = Math.min(
      Math.max(iconCenterX - floatingX - 7, 14),
      Math.max(14, cardWidth - 28),
    );

    arrow.style.left = `${String(arrowLeft)}px`;
    if (side === 'above') {
      arrow.style.top = 'auto';
      arrow.style.bottom = '-8px';
      arrow.style.transform = 'rotate(180deg)';
    } else {
      arrow.style.top = '-8px';
      arrow.style.bottom = 'auto';
      arrow.style.transform = 'none';
    }
  }

  private setupObservers(): void {
    if (!this.activeElement) return;

    if (!this.fieldResizeObserver) {
      this.fieldResizeObserver = new ResizeObserver(() => {
        this.schedulePositionUpdate();
      });
    }
    this.fieldResizeObserver.observe(this.activeElement);

    if (this.panelWrapper) {
      if (!this.wrapperResizeObserver) {
        this.wrapperResizeObserver = new ResizeObserver(() => {
          this.schedulePositionUpdate();
        });
      }
      this.wrapperResizeObserver.observe(this.panelWrapper);
    }
  }

  private cleanupObservers(): void {
    if (this.fieldResizeObserver) {
      this.fieldResizeObserver.disconnect();
      this.fieldResizeObserver = null;
    }
    if (this.wrapperResizeObserver) {
      this.wrapperResizeObserver.disconnect();
      this.wrapperResizeObserver = null;
    }
  }

  private retryError(): void {
    const element = this.activeElement;
    if (!element) {
      return;
    }
    const language =
      this.currentError?.code === 'INVALID_INPUT' ? (this.errorLanguage ?? undefined) : undefined;
    this.errorRetryState = 'loading';
    this.render();
    if (this.options.onRetrySuggestions) {
      if (language) {
        this.options.onRetrySuggestions(element, language);
      } else {
        this.options.onRetrySuggestions(element);
      }
    } else {
      this.options.onRetry?.(element);
    }
  }

  private setErrorLanguage(language: ErrorLanguage): void {
    this.errorLanguage = language;
    this.render();
  }

  private errorControls(): HTMLElement[] {
    return Array.from(
      this.container?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled])',
      ) ?? [],
    );
  }

  private handleErrorTab(event: KeyboardEvent): void {
    const field = this.activeElement;
    if (!field || !this.container) {
      return;
    }

    const shadowActive = this.surface?.root.activeElement ?? null;
    const insidePanel = shadowActive !== null && this.container.contains(shadowActive);
    const onField = document.activeElement === field;

    if (onField) {
      if (event.shiftKey) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      this.errorControls()[0]?.focus({ preventScroll: true });
      return;
    }

    if (!insidePanel) {
      return;
    }

    const controls = this.errorControls();
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) {
      return;
    }
    if (!event.shiftKey && shadowActive === last) {
      event.preventDefault();
      field.focus({ preventScroll: true });
    } else if (event.shiftKey && shadowActive === first) {
      event.preventDefault();
      field.focus({ preventScroll: true });
    }
  }

  private replaceSuggestion(kind: SuggestionKind): void {
    const element = this.activeElement;
    if (!element) {
      return;
    }
    const state = kind === 'translation' ? this.currentTranslation : this.currentImprovement;
    if (!state) {
      return;
    }
    const resultText = 'translatedText' in state ? state.translatedText : state.improvedText;
    const replaced =
      kind === 'translation'
        ? (this.options.onReplaceTranslation?.(element, resultText, state.originalText) ?? false)
        : (this.options.onReplaceImprovement?.(element, resultText, state.originalText) ?? false);

    if (!replaced) {
      this.currentTranslation = null;
      this.currentImprovement = null;
      this.notice = 'The text changed since these suggestions were generated.';
      this.render();
      return;
    }
    this.clear();
  }

  private copySuggestion(kind: SuggestionKind): void {
    if (kind === 'translation') {
      if (this.currentTranslation) {
        this.options.onCopyTranslation?.(this.currentTranslation.translatedText);
      }
      return;
    }
    if (this.currentImprovement) {
      this.options.onCopyImprovement?.(this.currentImprovement.improvedText);
    }
  }

  private handleWindowScrollOrResize = (): void => {
    if (this.activeElement) {
      this.schedulePositionUpdate();
    }
  };

  private handleVisualViewportResize = (): void => {
    if (this.activeElement) {
      this.schedulePositionUpdate();
    }
  };

  private handleFocusOut = (event: FocusEvent): void => {
    if (!this.menuState.isOpen) {
      return;
    }
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && (this.contains(next) || this.activeElement?.contains(next))) {
      return;
    }
    this.hideMenu();
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.activeElement) {
      if (this.customPromptState.isOpen) {
        this.hideCustomPrompt();
        return;
      }
      if (this.resultPopoverState.isOpen) {
        this.handleCloseResult();
        return;
      }
      if (this.menuState.isOpen) {
        const element = this.activeElement;
        this.hideMenu();
        element.focus({ preventScroll: true });
        return;
      }
      const element = this.activeElement;
      if (this.currentSuggestion) {
        this.options.onReject(element);
      }
      this.options.onCancel?.(element);
      this.dismiss();
      return;
    }

    if (event.key === 'Tab' && this.currentStatus === 'error') {
      this.handleErrorTab(event);
    }
  };

  private handleOutsideClick = (event: MouseEvent): void => {
    if (!this.host || !this.activeElement) {
      return;
    }
    const target = event.target as Node | null;
    const isAssistantSurface = (
      window as unknown as { __LW_ICON_SURFACE__?: (node: Node) => boolean }
    ).__LW_ICON_SURFACE__;
    if (
      target &&
      !this.host.contains(target) &&
      !this.activeElement.contains(target) &&
      !(isAssistantSurface?.(target) ?? false)
    ) {
      if (this.customPromptState.isOpen) {
        this.hideCustomPrompt();
        return;
      }
      if (this.resultPopoverState.isOpen) {
        this.handleCloseResult();
        return;
      }
      if (this.menuState.isOpen) {
        this.hideMenu();
        return;
      }
      this.dismiss();
    }
  };
}
