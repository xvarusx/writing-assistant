import {
  getChromeApi,
  loadSettingsFromStorage,
  mergeExtensionSettings,
} from '../shared/storage.ts';
import type { ExtensionSettings } from '../shared/types.ts';
import { WritingCorrectionEngine } from './correction-engine.ts';
import {
  resolveEditableFieldFromTarget,
  type EditableFieldElement,
} from './field-detector.ts';
import { readFieldText, replaceFieldRange } from './field-text.ts';
import { SuggestionUI } from './suggestion-ui.ts';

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
        // `idle` means "finished with no visible result" (no changes, cancelled,
        // or automatic mode). Hide the spinner so it cannot get stuck on screen.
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

  engine.start();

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
