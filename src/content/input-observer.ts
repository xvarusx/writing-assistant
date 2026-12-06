import { DEFAULT_DEBOUNCE_MS, DEFAULT_MIN_TEXT_LENGTH } from '../shared/default.ts';
import {
  extractFieldText,
  findEditableFields,
  isDomainExcluded,
  isEligibleField,
  isTextEligible,
  resolveEditableFieldFromTarget,
  resolveInsertionFieldFromTarget,
  type EditableFieldElement,
} from './field-detector.ts';
import { captureSelection } from './cursor-manager.ts';

export interface DebouncedInputEvent {
  element: EditableFieldElement;
  text: string;
  timestamp: number;
}

/**
 * The most recently focused insertion target. Unlike the active field, it is
 * kept after focus leaves the page (for example when the user clicks the
 * extension popup) so insertion still lands at the last caret position.
 */
export interface InsertionTargetSnapshot {
  element: EditableFieldElement;
  selection: { start: number; end: number } | null;
  lastFocused: number;
}

export interface InputObserverConfig {
  enabled: boolean;
  debounceMs: number;
  minTextLength: number;
  hostname: string;
  excludedDomains: readonly string[];
  excludedSelectors: readonly string[];
  trackInsertionTarget: boolean;
  // Auto-correction config
  autoCorrectEnabled: boolean;
  autoCorrectDebounceMs: number;
  autoCorrectMinWordLength: number;
  autoCorrectMaxWordLength: number;
  autoCorrectLanguage: string;
  autoCorrectIgnoreList: readonly string[];
  autoCorrectPerLanguageEnabled: Record<string, boolean>;
  autoCorrectPerSiteDisabled: Record<string, boolean>;
  personalDictionary: readonly string[];
}

export interface InputObserverCallbacks {
  onFieldDetected?: (element: EditableFieldElement) => void;
  onFieldRemoved?: (element: EditableFieldElement) => void;
  onActiveFieldChange?: (element: EditableFieldElement | null) => void;
  onInputActivity?: (element: EditableFieldElement) => void;
  onInputDebounced?: (event: DebouncedInputEvent) => void;
  onInsertionTargetChange?: (target: InsertionTargetSnapshot | null) => void;
  // Auto-correction callback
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
  onHistoryUndo?: (element: EditableFieldElement) => void;
}

export interface InputObserverOptions extends Partial<InputObserverConfig>, InputObserverCallbacks {
  root?: ParentNode;
}

const OBSERVED_ATTRIBUTES = [
  'contenteditable',
  'disabled',
  'readonly',
  'type',
  'hidden',
  'aria-disabled',
  'aria-readonly',
  'autocomplete',
  'inputmode',
  'class',
  'style',
  'data-wa-ignore',
  'data-writing-assistant-ignore',
];

export class InputObserver {
  private readonly root: ParentNode;
  private readonly callbacks: InputObserverCallbacks;
  private config: InputObserverConfig;

  private readonly observedFields = new Set<EditableFieldElement>();
  private readonly suppressedFields = new WeakSet<EditableFieldElement>();
  private readonly debounceTimers = new Map<EditableFieldElement, ReturnType<typeof setTimeout>>();
  private readonly inputListeners = new Map<EditableFieldElement, () => void>();
  private mutationObserver: MutationObserver | null = null;
  private activeField: EditableFieldElement | null = null;
  private insertionTarget: InsertionTargetSnapshot | null = null;
  private started = false;

  constructor(options: InputObserverOptions = {}) {
    this.root = options.root ?? document;
    this.callbacks = {
      ...(options.onFieldDetected ? { onFieldDetected: options.onFieldDetected } : {}),
      ...(options.onFieldRemoved ? { onFieldRemoved: options.onFieldRemoved } : {}),
      ...(options.onActiveFieldChange ? { onActiveFieldChange: options.onActiveFieldChange } : {}),
      ...(options.onInputActivity ? { onInputActivity: options.onInputActivity } : {}),
      ...(options.onInputDebounced ? { onInputDebounced: options.onInputDebounced } : {}),
      ...(options.onInsertionTargetChange
        ? { onInsertionTargetChange: options.onInsertionTargetChange }
        : {}),
      ...(options.onAutoCorrectWord ? { onAutoCorrectWord: options.onAutoCorrectWord } : {}),
      ...(options.onHistoryUndo ? { onHistoryUndo: options.onHistoryUndo } : {}),
    };
    this.config = {
      enabled: options.enabled ?? true,
      debounceMs: options.debounceMs ?? DEFAULT_DEBOUNCE_MS,
      minTextLength: options.minTextLength ?? DEFAULT_MIN_TEXT_LENGTH,
      hostname: options.hostname ?? (typeof location !== 'undefined' ? location.hostname : ''),
      excludedDomains: options.excludedDomains ?? [],
      excludedSelectors: options.excludedSelectors ?? [],
      trackInsertionTarget: options.trackInsertionTarget ?? false,
      // Auto-correction defaults
      autoCorrectEnabled: options.autoCorrectEnabled ?? false,
      autoCorrectDebounceMs: options.autoCorrectDebounceMs ?? 50,
      autoCorrectMinWordLength: options.autoCorrectMinWordLength ?? 2,
      autoCorrectMaxWordLength: options.autoCorrectMaxWordLength ?? 50,
      autoCorrectLanguage: options.autoCorrectLanguage ?? 'auto',
      autoCorrectIgnoreList: options.autoCorrectIgnoreList ?? [],
      autoCorrectPerLanguageEnabled: options.autoCorrectPerLanguageEnabled ?? {},
      autoCorrectPerSiteDisabled: options.autoCorrectPerSiteDisabled ?? {},
      personalDictionary: options.personalDictionary ?? [],
    };
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;

    this.root.addEventListener('focusin', this.handleFocusIn);
    this.root.addEventListener('focusout', this.handleFocusOut);
    if (typeof document !== 'undefined') {
      document.addEventListener('selectionchange', this.handleSelectionChange);
    }

    // Auto-correction: listen for beforeinput/input events for word boundary detection
    if (this.config.autoCorrectEnabled) {
      this.root.addEventListener('beforeinput', this.handleBeforeInput, true);
      this.root.addEventListener('input', this.handleInput, true);
      this.root.addEventListener('compositionstart', this.handleCompositionStart, true);
      this.root.addEventListener('compositionend', this.handleCompositionEnd, true);
    }

    if (!this.isSiteDisabled()) {
      this.scanRoot(this.root);
    }

    const observeTarget = this.root instanceof Document ? this.root.documentElement : this.root;
    this.mutationObserver = new MutationObserver(this.handleMutations);
    this.mutationObserver.observe(observeTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: OBSERVED_ATTRIBUTES,
    });

    if (typeof document !== 'undefined' && document.activeElement) {
      this.updateActiveField(
        resolveEditableFieldFromTarget(document.activeElement, {
          excludedSelectors: this.config.excludedSelectors,
        }),
      );
    }
  }

  stop(): void {
    if (!this.started) {
      return;
    }
    this.started = false;

    this.root.removeEventListener('focusin', this.handleFocusIn);
    this.root.removeEventListener('focusout', this.handleFocusOut);
    if (typeof document !== 'undefined') {
      document.removeEventListener('selectionchange', this.handleSelectionChange);
    }

    // Auto-correction: remove event listeners
    this.root.removeEventListener('beforeinput', this.handleBeforeInput, true);
    this.root.removeEventListener('input', this.handleInput, true);
    this.root.removeEventListener('compositionstart', this.handleCompositionStart, true);
    this.root.removeEventListener('compositionend', this.handleCompositionEnd, true);

    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
      this.mutationObserver = null;
    }

    this.clearAllTimers();
    for (const element of Array.from(this.observedFields)) {
      this.unobserveField(element);
    }
    this.updateActiveField(null);
    this.setInsertionTarget(null);
  }

  updateConfig(partial: Partial<InputObserverConfig>): void {
    this.config = {
      ...this.config,
      ...partial,
    };

    if (!this.started) {
      return;
    }

    if (!this.config.trackInsertionTarget) {
      this.setInsertionTarget(null);
    }

    if (this.isSiteDisabled()) {
      this.clearAllTimers();
      for (const element of Array.from(this.observedFields)) {
        this.unobserveField(element);
      }
      this.updateActiveField(null);
      this.setInsertionTarget(null);
      return;
    }

    for (const element of Array.from(this.observedFields)) {
      if (!isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })) {
        this.unobserveField(element);
      }
    }
    this.scanRoot(this.root);
  }

  getObservedFields(): ReadonlyArray<EditableFieldElement> {
    return Array.from(this.observedFields);
  }

  getActiveField(): EditableFieldElement | null {
    return this.activeField;
  }

  /**
   * The editor that most recently received focus, together with the caret or
   * selection it had at that point. It deliberately survives focus leaving the
   * page so the popup can insert at the last known position.
   */
  getInsertionTarget(): InsertionTargetSnapshot | null {
    return this.insertionTarget;
  }

  cancelPending(element: EditableFieldElement): void {
    const timer = this.debounceTimers.get(element);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.debounceTimers.delete(element);
    }
  }

  observeElement(element: EditableFieldElement): boolean {
    if (!isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })) {
      return false;
    }
    this.observeField(element);
    return true;
  }

  isObserving(element: EditableFieldElement): boolean {
    return this.observedFields.has(element);
  }

  runWithoutInputTracking(element: EditableFieldElement, action: () => void): void {
    this.suppressedFields.add(element);
    try {
      action();
    } finally {
      this.suppressedFields.delete(element);
    }
  }

  private isSiteDisabled(): boolean {
    return (
      !this.config.enabled || isDomainExcluded(this.config.hostname, this.config.excludedDomains)
    );
  }

  private scanRoot(target: ParentNode): void {
    const fields = findEditableFields(target, {
      excludedSelectors: this.config.excludedSelectors,
    });
    for (const field of fields) {
      this.observeField(field);
    }
  }

  private observeField(element: EditableFieldElement): void {
    if (this.observedFields.has(element)) {
      return;
    }
    const listener = (): void => {
      this.handleFieldInput(element);
    };
    this.observedFields.add(element);
    this.inputListeners.set(element, listener);
    element.addEventListener('input', listener);
    this.callbacks.onFieldDetected?.(element);
  }

  private unobserveField(element: EditableFieldElement): void {
    if (!this.observedFields.has(element)) {
      return;
    }
    this.cancelPending(element);
    const listener = this.inputListeners.get(element);
    if (listener) {
      element.removeEventListener('input', listener);
      this.inputListeners.delete(element);
    }
    this.observedFields.delete(element);
    if (this.activeField === element) {
      this.updateActiveField(null);
    }
    if (this.insertionTarget?.element === element) {
      this.setInsertionTarget(null);
    }
    this.callbacks.onFieldRemoved?.(element);
  }

  private handleFieldInput(element: EditableFieldElement): void {
    if (this.suppressedFields.has(element)) {
      return;
    }

    if (this.insertionTarget?.element === element) {
      this.refreshInsertionTarget(element);
    }

    this.cancelPending(element);
    this.callbacks.onInputActivity?.(element);

    if (this.isSiteDisabled()) {
      return;
    }

    // Eligibility is re-checked by the mutation/focus observers. Avoid the
    // `getComputedStyle()` cost of `isEligibleField()` on every keystroke.
    if (!element.isConnected) {
      this.unobserveField(element);
      return;
    }

    const text = extractFieldText(element);
    if (!isTextEligible(text, this.config.minTextLength)) {
      return;
    }

    const delay = Math.max(0, this.config.debounceMs);
    const timer = setTimeout(() => {
      this.debounceTimers.delete(element);
      this.flushDebouncedInput(element);
    }, delay);
    this.debounceTimers.set(element, timer);
  }

  private flushDebouncedInput(element: EditableFieldElement): void {
    if (!this.started || this.isSiteDisabled() || !element.isConnected) {
      return;
    }
    if (!isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })) {
      this.unobserveField(element);
      return;
    }
    const text = extractFieldText(element);
    if (!isTextEligible(text, this.config.minTextLength)) {
      return;
    }
    this.callbacks.onInputDebounced?.({
      element,
      text,
      timestamp: Date.now(),
    });
  }

  private clearAllTimers(): void {
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
  }

  private updateActiveField(next: EditableFieldElement | null): void {
    if (this.activeField === next) {
      return;
    }
    this.activeField = next;
    this.callbacks.onActiveFieldChange?.(next);
  }

  private setInsertionTarget(next: InsertionTargetSnapshot | null): void {
    if (this.insertionTarget === next) {
      return;
    }
    this.insertionTarget = next;
    this.callbacks.onInsertionTargetChange?.(next);
  }

  /** Capture the current caret/selection for the tracked insertion editor. */
  private refreshInsertionTarget(element: EditableFieldElement): void {
    if (!this.config.trackInsertionTarget || !element.isConnected) {
      return;
    }
    const snapshot = captureSelection(element);
    // Focus loss can make the DOM selection unavailable even though the caret
    // is still valid for insertion. Keep the last known range in that case.
    const previous =
      this.insertionTarget?.element === element ? this.insertionTarget.selection : null;
    this.setInsertionTarget({
      element,
      selection: snapshot ? { start: snapshot.start, end: snapshot.end } : previous,
      lastFocused: Date.now(),
    });
  }

  private readonly handleSelectionChange = (): void => {
    if (!this.started || !this.config.trackInsertionTarget || this.isSiteDisabled()) {
      return;
    }
    const target = this.insertionTarget;
    if (!target || !target.element.isConnected) {
      return;
    }
    this.refreshInsertionTarget(target.element);
  };

  private readonly handleFocusIn = (event: Event): void => {
    if (this.isSiteDisabled()) {
      return;
    }
    const field = resolveEditableFieldFromTarget(event.target, {
      excludedSelectors: this.config.excludedSelectors,
    });
    if (field && !this.observedFields.has(field)) {
      this.observeField(field);
    }
    this.updateActiveField(field);

    const insertionField = resolveInsertionFieldFromTarget(event.target, {
      excludedSelectors: this.config.excludedSelectors,
    });
    if (insertionField) {
      this.refreshInsertionTarget(insertionField);
    }
  };

  private readonly handleFocusOut = (event: Event): void => {
    const focusEvent = event as FocusEvent;
    const leavingField = resolveEditableFieldFromTarget(focusEvent.target, {
      excludedSelectors: this.config.excludedSelectors,
    });
    if (leavingField) {
      this.cancelPending(leavingField);
    }

    // Keep the caret position from the moment focus leaves. The editor is the
    // insertion target even after the user clicks the extension popup.
    const leavingInsertionField = resolveInsertionFieldFromTarget(focusEvent.target, {
      excludedSelectors: this.config.excludedSelectors,
    });
    if (leavingInsertionField && this.insertionTarget?.element === leavingInsertionField) {
      this.refreshInsertionTarget(leavingInsertionField);
    }

    const enteringField = resolveEditableFieldFromTarget(focusEvent.relatedTarget, {
      excludedSelectors: this.config.excludedSelectors,
    });
    this.updateActiveField(enteringField);
  };

  private readonly handleMutations = (mutations: MutationRecord[]): void => {
    if (this.isSiteDisabled()) {
      return;
    }

    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        for (const removed of mutation.removedNodes) {
          this.handleRemovedNode(removed);
        }
        for (const added of mutation.addedNodes) {
          this.handleAddedNode(added);
        }
      } else if (mutation.type === 'attributes' && mutation.target instanceof Element) {
        this.handleAttributeMutation(mutation.target);
      }
    }
  };

  private handleAddedNode(node: Node): void {
    if (node instanceof Element) {
      this.scanRoot(node);
    }
  }

  private handleRemovedNode(node: Node): void {
    if (!(node instanceof Element)) {
      return;
    }
    for (const observed of Array.from(this.observedFields)) {
      if (observed === node || node.contains(observed) || !observed.isConnected) {
        this.unobserveField(observed);
      }
    }
    const target = this.insertionTarget;
    if (target && (target.element === node || node.contains(target.element))) {
      this.setInsertionTarget(null);
    }
  }

  private handleAttributeMutation(target: Element): void {
    const opts = { excludedSelectors: this.config.excludedSelectors };
    for (const observed of Array.from(this.observedFields)) {
      if ((observed === target || target.contains(observed)) && !isEligibleField(observed, opts)) {
        this.unobserveField(observed);
      }
    }
    if (isEligibleField(target, opts)) {
      this.observeField(target);
    }
  }

  // ========== Auto-correction event handlers ==========

  private readonly handleBeforeInput = (rawEvent: Event): void => {
    if (!this.config.autoCorrectEnabled) return;
    const event = rawEvent as InputEvent;

    const target = event.target as EditableFieldElement | null;
    if (!target || !this.isEligibleForAutoCorrect(target)) return;

    // Only trigger on space or Enter (not punctuation per clarification)
    if (event.inputType === 'insertText' && event.data) {
      const lastChar = event.data.slice(-1);
      if (lastChar !== ' ' && lastChar !== '\n') return;
    } else if (event.inputType !== 'insertText') {
      return;
    }

    this.scheduleAutoCorrect(target);
  };

  private readonly handleInput = (rawEvent: Event): void => {
    if (!this.config.autoCorrectEnabled) return;
    const event = rawEvent as InputEvent;

    const target = event.target as EditableFieldElement | null;
    if (!target || !this.isEligibleForAutoCorrect(target)) return;

    if (event.inputType === 'historyUndo') {
      this.callbacks.onHistoryUndo?.(target);
      return;
    }

    // Fallback for browsers without beforeinput support
    if (event.inputType === 'insertText' && event.data) {
      const lastChar = event.data.slice(-1);
      if (lastChar !== ' ' && lastChar !== '\n') return;
    } else if (event.inputType !== 'insertText') {
      return;
    }

    this.scheduleAutoCorrect(target);
  };

  private readonly handleCompositionStart = (rawEvent: Event): void => {
    const event = rawEvent as CompositionEvent;
    const target = event.target as EditableFieldElement | null;
    if (target) {
      (target as unknown as { __composing: boolean }).__composing = true;
    }
  };

  private readonly handleCompositionEnd = (rawEvent: Event): void => {
    const event = rawEvent as CompositionEvent;
    const target = event.target as EditableFieldElement | null;
    if (target) {
      (target as unknown as { __composing: boolean }).__composing = false;
      // Check for word boundary after composition ends
      if (this.config.autoCorrectEnabled && this.isEligibleForAutoCorrect(target)) {
        this.scheduleAutoCorrect(target);
      }
    }
  };

  private isEligibleForAutoCorrect(element: EditableFieldElement): boolean {
    // Check if element is eligible for auto-correction
    if (!isEligibleField(element, { excludedSelectors: this.config.excludedSelectors })) {
      return false;
    }

    // Skip sensitive fields
    if (element instanceof HTMLInputElement) {
      const excludedTypes = ['password', 'email', 'url', 'number', 'search', 'tel'];
      if (excludedTypes.includes(element.type)) return false;
      if (element.autocomplete === 'off') return false;
      if (!element.spellcheck) return false;
    }

    // Skip fields with special attributes
    if (
      element.hasAttribute('data-1p-ignore') ||
      element.hasAttribute('data-lpignore') ||
      element.hasAttribute('data-bwignore') ||
      element.hasAttribute('data-wa-ignore') ||
      element.hasAttribute('data-writing-assistant-ignore')
    ) {
      return false;
    }

    // Skip code editors
    if (element.closest('.monaco-editor, .CodeMirror, .ace_editor, pre, code')) {
      return false;
    }

    // Check per-site disable
    const hostname = this.config.hostname.toLowerCase();
    if (this.config.autoCorrectPerSiteDisabled[hostname] === true) {
      return false;
    }

    return true;
  }

  private scheduleAutoCorrect(element: EditableFieldElement): void {
    if ((element as unknown as { __composing: boolean }).__composing) return; // Don't interrupt IME composition

    // Clear existing timer
    const existingTimer = this.autoCorrectTimers.get(element);
    if (existingTimer) clearTimeout(existingTimer);

    // Debounce the auto-correction
    const timer = setTimeout(() => {
      this.autoCorrectTimers.delete(element);
      this.performAutoCorrect(element);
    }, this.config.autoCorrectDebounceMs);

    this.autoCorrectTimers.set(element, timer);
  }

  private performAutoCorrect(element: EditableFieldElement): void {
    const text = extractFieldText(element);
    const selection = captureSelection(element);
    if (!selection || selection.end <= selection.start) return;

    const caretOffset = selection.end;
    const wordInfo = this.extractCompletedWord(text, caretOffset);
    if (!wordInfo) return;

    const word = wordInfo.word;
    if (this.shouldSkipWord(word)) return;

    // Check if word is in personal dictionary
    if (this.config.personalDictionary.includes(word.toLowerCase())) return;

    // Check if language is enabled
    const lang = this.config.autoCorrectLanguage;
    if (lang !== 'auto' && !this.config.autoCorrectPerLanguageEnabled[lang]) return;

    // Fire the auto-correction callback
    this.callbacks.onAutoCorrectWord?.({
      element,
      word: wordInfo.word,
      startOffset: wordInfo.startOffset,
      endOffset: wordInfo.endOffset,
      language: lang,
      isCapitalized: wordInfo.isCapitalized,
      isAllCaps: wordInfo.isAllCaps,
      contextBefore: wordInfo.contextBefore,
      contextAfter: wordInfo.contextAfter,
    });
  }

  private extractCompletedWord(
    text: string,
    caretOffset: number,
  ): {
    word: string;
    startOffset: number;
    endOffset: number;
    isCapitalized: boolean;
    isAllCaps: boolean;
    contextBefore: string;
    contextAfter: string;
  } | null {
    // Find the word boundary before the caret
    let end = caretOffset;
    while (end > 0 && /\s/.test(text[end - 1] ?? '')) end--; // Skip trailing whitespace
    if (end === 0) return null;

    let start = end;
    while (start > 0 && !/\s/.test(text[start - 1] ?? '')) start--;

    const word = text.slice(start, end);
    if (
      word.length < this.config.autoCorrectMinWordLength ||
      word.length > this.config.autoCorrectMaxWordLength
    ) {
      return null;
    }

    // Check if the trigger was space or Enter (the character after the word)
    const nextChar = text[end];
    if (nextChar !== ' ' && nextChar !== '\n') return null;

    const firstChar = word[0] ?? '';
    const rest = word.slice(1);
    const isCapitalized = firstChar === firstChar.toUpperCase() && rest === rest.toLowerCase();
    const isAllCaps = word === word.toUpperCase() && word.length > 1;

    return {
      word,
      startOffset: start,
      endOffset: end,
      isCapitalized,
      isAllCaps,
      contextBefore: text.slice(Math.max(0, start - 20), start),
      contextAfter: text.slice(end, Math.min(text.length, end + 20)),
    };
  }

  private shouldSkipWord(word: string): boolean {
    // Check ignore list
    if (this.config.autoCorrectIgnoreList.includes(word.toLowerCase())) return true;

    // Skip patterns
    if (/^\d+$/.test(word)) return true; // Only digits
    if (/^https?:\/\//.test(word)) return true; // URLs
    if (/^[\w.-]+@[\w.-]+\.\w+$/.test(word)) return true; // Emails
    if (/^#\w+$/.test(word)) return true; // Hashtags
    if (/^@\w+$/.test(word)) return true; // Mentions
    if (/^[\w/\\.-]+$/.test(word)) return true; // File paths
    if (/^[A-Z]{2,}$/.test(word)) return true; // ALL-CAPS acronyms (2+ chars)
    if (/^`.*`$/.test(word)) return true; // Inline code

    return false;
  }

  // Timer map for auto-correction debouncing
  private autoCorrectTimers: Map<EditableFieldElement, ReturnType<typeof setTimeout>> = new Map();
}
