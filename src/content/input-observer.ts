import { DEFAULT_DEBOUNCE_MS, DEFAULT_MIN_TEXT_LENGTH } from '../shared/default.ts';
import {
  extractFieldText,
  findEditableFields,
  isDomainExcluded,
  isEligibleField,
  isTextEligible,
  resolveEditableFieldFromTarget,
  type EditableFieldElement,
} from './field-detector.ts';

export interface DebouncedInputEvent {
  element: EditableFieldElement;
  text: string;
  timestamp: number;
}

export interface InputObserverConfig {
  enabled: boolean;
  debounceMs: number;
  minTextLength: number;
  hostname: string;
  excludedDomains: readonly string[];
  excludedSelectors: readonly string[];
}

export interface InputObserverCallbacks {
  onFieldDetected?: (element: EditableFieldElement) => void;
  onFieldRemoved?: (element: EditableFieldElement) => void;
  onActiveFieldChange?: (element: EditableFieldElement | null) => void;
  onInputActivity?: (element: EditableFieldElement) => void;
  onInputDebounced?: (event: DebouncedInputEvent) => void;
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
  private started = false;

  constructor(options: InputObserverOptions = {}) {
    this.root = options.root ?? document;
    this.callbacks = {
      ...(options.onFieldDetected ? { onFieldDetected: options.onFieldDetected } : {}),
      ...(options.onFieldRemoved ? { onFieldRemoved: options.onFieldRemoved } : {}),
      ...(options.onActiveFieldChange ? { onActiveFieldChange: options.onActiveFieldChange } : {}),
      ...(options.onInputActivity ? { onInputActivity: options.onInputActivity } : {}),
      ...(options.onInputDebounced ? { onInputDebounced: options.onInputDebounced } : {}),
    };
    this.config = {
      enabled: options.enabled ?? true,
      debounceMs: options.debounceMs ?? DEFAULT_DEBOUNCE_MS,
      minTextLength: options.minTextLength ?? DEFAULT_MIN_TEXT_LENGTH,
      hostname: options.hostname ?? (typeof location !== 'undefined' ? location.hostname : ''),
      excludedDomains: options.excludedDomains ?? [],
      excludedSelectors: options.excludedSelectors ?? [],
    };
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;

    this.root.addEventListener('focusin', this.handleFocusIn);
    this.root.addEventListener('focusout', this.handleFocusOut);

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

    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
      this.mutationObserver = null;
    }

    this.clearAllTimers();
    for (const element of Array.from(this.observedFields)) {
      this.unobserveField(element);
    }
    this.updateActiveField(null);
  }

  updateConfig(partial: Partial<InputObserverConfig>): void {
    this.config = {
      ...this.config,
      ...partial,
    };

    if (!this.started) {
      return;
    }

    if (this.isSiteDisabled()) {
      this.clearAllTimers();
      for (const element of Array.from(this.observedFields)) {
        this.unobserveField(element);
      }
      this.updateActiveField(null);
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
    this.callbacks.onFieldRemoved?.(element);
  }

  private handleFieldInput(element: EditableFieldElement): void {
    if (this.suppressedFields.has(element)) {
      return;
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
  };

  private readonly handleFocusOut = (event: Event): void => {
    const focusEvent = event as FocusEvent;
    const leavingField = resolveEditableFieldFromTarget(focusEvent.target, {
      excludedSelectors: this.config.excludedSelectors,
    });
    if (leavingField) {
      this.cancelPending(leavingField);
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
}
