import {
  getChromeApi,
  loadSettingsFromStorage,
  mergeExtensionSettings,
} from '../shared/storage.ts';
import type { ExtensionSettings } from '../shared/types.ts';
import { WritingCorrectionEngine } from './correction-engine.ts';
import {
  resolveEditableFieldFromTarget,
  isEligibleField,
  type EditableFieldElement,
} from './field-detector.ts';
import { readFieldText, replaceFieldRange } from './field-text.ts';
import { captureSelection } from './cursor-manager.ts';
import { SuggestionUI } from './suggestion-ui.ts';
import { SuggestionIconRenderer } from './icon-renderer.ts';
import { detectLanguage } from './language-detector.ts';
import type {
  CancelRequestResponse,
  ImproveTextResponse,
  TranslateTextResponse,
} from '../shared/messages.ts';

/**
 * Maximum amount of text the suggestion panel will process in one request.
 * Longer fields must be partially selected by the user.
 */
const MAX_SUGGESTION_TEXT_LENGTH = 5000;

function toEngineConfig(settings: ExtensionSettings) {
  return {
    enabled: settings.enabled,
    mode: settings.correctionMode,
    language: settings.defaultLanguage,
    model: settings.model,
    debounceMs: settings.debounceMs,
    minTextLength: settings.minTextLength,
    excludedDomains: settings.excludedDomains,
    excludedSelectors: settings.excludedSelectors,
  };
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
export function applySuggestionText(element: EditableFieldElement, text: string): void {
  if (!element.isConnected) {
    return;
  }
  const current = readFieldText(element);
  const selection = captureSelection(element);
  if (selection && selection.end > selection.start) {
    replaceFieldRange(element, selection.start, selection.end, text, text);
  } else {
    replaceFieldRange(element, 0, current.length, text, text);
  }
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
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
  const settings = await loadSettingsFromStorage();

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
    // New callbacks for translation/improvement suggestions
    onReplaceTranslation: (element, text) => {
      applySuggestionText(element, text);
    },
    onCopyTranslation: (text) => {
      copyToClipboard(text);
    },
    onRegenerateTranslation: (element) => {
      void requestSuggestionPart(element, 'translation');
    },
    onReplaceImprovement: (element, text) => {
      applySuggestionText(element, text);
    },
    onCopyImprovement: (text) => {
      copyToClipboard(text);
    },
    onRegenerateImprovement: (element) => {
      void requestSuggestionPart(element, 'improvement');
    },
    onRetrySuggestions: (element) => {
      void requestSuggestions(element);
    },
    onDismiss: (element) => {
      if (element.isConnected && isEligibleField(element)) {
        showIconForField(element);
      }
    },
  });

  const engine = new WritingCorrectionEngine({
    ...toEngineConfig(settings),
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

  engine.start();

  // Track the currently active field for suggestions
  let activeRequestId: number | null = null;
  let suggestionRun = 0;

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
   * Runs language detection locally, then sends parallel requests to the background.
   */
  async function requestSuggestions(field: EditableFieldElement): Promise<void> {
    const text = resolveSuggestionText(field);
    if (text === null) {
      return;
    }

    // Detect language locally
    const lang = detectLanguage(text);
    if (lang === 'unknown') {
      ui.showError(field, {
        code: 'INVALID_INPUT',
        message: 'Could not detect language. Please select text manually.',
        retryable: false,
      });
      return;
    }

    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      ui.showError(field, {
        code: 'CONNECTION_FAILED',
        message: 'Chrome runtime messaging unavailable. Reload the page and try again.',
        retryable: true,
      });
      return;
    }

    // Cancel any in-flight suggestion requests so the worker stops generating.
    if (activeRequestId !== null) {
      const previousId = activeRequestId;
      void chromeApi.runtime
        .sendMessage<{ type: 'CANCEL_REQUEST'; requestId: number }, CancelRequestResponse>({
          type: 'CANCEL_REQUEST',
          requestId: previousId,
        })
        .catch(() => undefined);
    }

    const run = ++suggestionRun;
    const requestId = Date.now();
    activeRequestId = requestId;

    const sourceLanguage = lang;
    const targetLanguage = lang === 'en' ? 'fr' : 'en';

    // Show loading state
    ui.showSuggestionsLoading(field, { translation: true, improvement: true });

    const translatePayload = {
      type: 'TRANSLATE_TEXT' as const,
      requestId,
      text,
      sourceLanguage,
      targetLanguage,
    };
    const improvePayload = {
      type: 'IMPROVE_TEXT' as const,
      requestId,
      text,
      language: lang,
    };

    try {
      const [translateResponse, improveResponse] = await Promise.all([
        chromeApi.runtime.sendMessage<typeof translatePayload, TranslateTextResponse>(
          translatePayload,
        ),
        chromeApi.runtime.sendMessage<typeof improvePayload, ImproveTextResponse>(improvePayload),
      ]);

      // Ignore stale responses (a newer request has started since).
      if (run !== suggestionRun) {
        return;
      }

      if (!translateResponse.ok) {
        ui.showError(field, translateResponse.error);
        return;
      }
      if (!improveResponse.ok) {
        ui.showError(field, improveResponse.error);
        return;
      }

      ui.showSuggestions(field, {
        translation: {
          originalText: text,
          translatedText: translateResponse.data.translatedText,
          sourceLanguage,
          targetLanguage,
        },
        improvement: {
          originalText: text,
          improvedText: improveResponse.data.improvedText,
          language: lang,
        },
      });
    } catch (error) {
      if (run !== suggestionRun) {
        return;
      }
      ui.showError(field, {
        code: 'CONNECTION_FAILED',
        message:
          error instanceof Error ? error.message : 'Failed to connect to suggestion service',
        retryable: true,
      });
    } finally {
      if (activeRequestId === requestId) {
        activeRequestId = null;
      }
    }
  }

  /**
   * Regenerates a single suggestion (translation or improvement) while keeping
   * the other one on screen. Used by the per-suggestion "Regenerate" buttons.
   */
  async function requestSuggestionPart(
    field: EditableFieldElement,
    part: 'translation' | 'improvement',
  ): Promise<void> {
    const text = resolveSuggestionText(field);
    if (text === null) {
      return;
    }

    const lang = detectLanguage(text);
    if (lang === 'unknown') {
      ui.showError(field, {
        code: 'INVALID_INPUT',
        message: 'Could not detect language. Please select text manually.',
        retryable: false,
      });
      return;
    }

    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) {
      ui.showError(field, {
        code: 'CONNECTION_FAILED',
        message: 'Chrome runtime messaging unavailable. Reload the page and try again.',
        retryable: true,
      });
      return;
    }

    const run = ++suggestionRun;
    const requestId = Date.now();
    activeRequestId = requestId;

    try {
      if (part === 'translation') {
        const sourceLanguage = lang;
        const targetLanguage = lang === 'en' ? 'fr' : 'en';
        ui.showTranslationLoading(field);
        const payload = {
          type: 'TRANSLATE_TEXT' as const,
          requestId,
          text,
          sourceLanguage,
          targetLanguage,
        };
        const response = await chromeApi.runtime.sendMessage<
          typeof payload,
          TranslateTextResponse
        >(payload);
        if (run !== suggestionRun) {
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
      } else {
        ui.showImprovementLoading(field);
        const payload = {
          type: 'IMPROVE_TEXT' as const,
          requestId,
          text,
          language: lang,
        };
        const response = await chromeApi.runtime.sendMessage<
          typeof payload,
          ImproveTextResponse
        >(payload);
        if (run !== suggestionRun) {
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
      }
    } catch (error) {
      if (run !== suggestionRun) {
        return;
      }
      ui.showError(field, {
        code: 'CONNECTION_FAILED',
        message:
          error instanceof Error ? error.message : 'Failed to connect to suggestion service',
        retryable: true,
      });
    } finally {
      if (activeRequestId === requestId) {
        activeRequestId = null;
      }
    }
  }

  // Show/hide icon handlers
  function showIconForField(field: EditableFieldElement): void {
    iconRenderer.showFor(field, () => {
      void requestSuggestions(field);
    });
  }

  function hideIcon(): void {
    iconRenderer.hide();
  }

  // Track hover/focus state
  let hoverTimeout: ReturnType<typeof setTimeout> | null = null;
  let focusTimeout: ReturnType<typeof setTimeout> | null = null;

  // Wire up focus/hover via direct event listeners on document
  document.addEventListener(
    'focusin',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field && isEligibleField(field)) {
        if (focusTimeout) clearTimeout(focusTimeout);
        focusTimeout = setTimeout(() => {
          showIconForField(field);
        }, 50);
      }
    },
    true,
  );

  document.addEventListener(
    'focusout',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field) {
        if (focusTimeout) clearTimeout(focusTimeout);
        focusTimeout = setTimeout(() => {
          // Don't hide if the icon or panel is focused/open
          if (!iconRenderer.isFocused() && !ui.isPanelFocused() && !ui.isOpen()) {
            hideIcon();
          }
        }, 100);
      }
    },
    true,
  );

  document.addEventListener(
    'mouseover',
    (event) => {
      const field = resolveEditableFieldFromTarget(event.target);
      if (field && isEligibleField(field)) {
            if (hoverTimeout) clearTimeout(hoverTimeout);
        hoverTimeout = setTimeout(() => { showIconForField(field); }, 100);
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
          // Don't hide if the icon or panel is focused/hovered/open
          if (!iconRenderer.isFocused() && !ui.isPanelFocused() && !ui.isOpen()) {
            hideIcon();
          }
        }, 200);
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
      ui.showAssistant(field);
    },
    true,
  );

  const chromeApi = getChromeApi();
  if (chromeApi?.storage.onChanged) {
    chromeApi.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes['settings']) {
        return;
      }
      const nextSettings = mergeExtensionSettings(changes['settings'].newValue);
      engine.updateConfig(toEngineConfig(nextSettings));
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
        const result =
          typeof payload.subject === 'string' && typeof payload.body === 'string'
            ? insertEmailDraft(payload.subject, payload.body)
            : { subject: false, body: false };
        sendResponse({ ok: true, data: result });
        return true;
      }
      return false;
    });
  }
}

void initContentScript();