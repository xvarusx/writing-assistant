import type {
  InsertionMethod,
  InsertionResult,
  InsertionSource,
  SelectionRange,
  WebmailPlatform,
} from '../../shared/insertion/types.ts';
import { runInsertionMethodChain } from '../../shared/insertion/method-chain.ts';
import {
  isInsertionEligibleField,
  resolveInsertionFieldFromTarget,
  type EditableFieldElement,
} from '../field-detector.ts';
import { createExecCommandMethod } from '../insertion-methods/exec-command.ts';
import { createDomManipulationMethod } from '../insertion-methods/dom-manipulation.ts';
import { createInsertTextApiMethod } from '../insertion-methods/platform-api.ts';
import { createClipboardFallbackMethod } from '../insertion-methods/clipboard-fallback.ts';

export interface AdapterInsertOptions {
  element: EditableFieldElement;
  text: string;
  html?: string;
  source: InsertionSource;
  selection: SelectionRange | null;
  frameId: string;
}

export interface InsertionAdapter {
  readonly platform: WebmailPlatform;
  detectEditor(root: ParentNode): EditableFieldElement | null;
  insertText(options: AdapterInsertOptions): Promise<InsertionResult>;
}

const GENERIC_EDITOR_SELECTORS = [
  'div[contenteditable="true"]',
  'div[contenteditable=""]',
  '[contenteditable="plaintext-only"]',
  'textarea',
  'input[type="text"]',
  'input[type="search"]',
];

/**
 * Strategy base for platform adapters. Platform-specific knowledge is limited
 * to the selector list and method priority held by `WebmailPlatform`; the
 * insertion mechanics are shared so every platform gets the same fallback
 * guarantees.
 */
export abstract class BaseInsertionAdapter implements InsertionAdapter {
  abstract readonly platform: WebmailPlatform;

  protected readonly notifyClipboard: ((message: string) => void) | undefined;

  constructor(notifyClipboard?: (message: string) => void) {
    this.notifyClipboard = notifyClipboard;
  }

  detectEditor(root: ParentNode): EditableFieldElement | null {
    const document = root instanceof Document ? root : root.ownerDocument;
    if (!document) {
      return null;
    }

    const active = resolveInsertionFieldFromTarget(document.activeElement);
    if (active) {
      return active;
    }

    const selectors = [...this.platform.domMarkers, ...GENERIC_EDITOR_SELECTORS];
    for (const selector of selectors) {
      let candidate: Element | null;
      try {
        candidate = document.querySelector(selector);
      } catch {
        continue;
      }
      if (candidate && isInsertionEligibleField(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  protected createMethods(): InsertionMethod[] {
    return this.platform.insertionMethodPriority.map((type, index) => {
      const priority = index + 1;
      switch (type) {
        case 'EXEC_COMMAND':
          return createExecCommandMethod(priority);
        case 'INSERT_TEXT_API':
          return createInsertTextApiMethod(priority);
        case 'DOM_MANIPULATION':
          return createDomManipulationMethod(priority);
        case 'PLATFORM_API':
          // No supported webmail platform exposes a scriptable editor API.
          return {
            type: 'PLATFORM_API',
            priority,
            applicable: () => false,
            execute: () => Promise.resolve({ success: false, error: 'PLATFORM_UNSUPPORTED' }),
          };
        case 'CLIPBOARD':
          return createClipboardFallbackMethod(priority);
      }
    });
  }

  async insertText(options: AdapterInsertOptions): Promise<InsertionResult> {
    const document = options.element.ownerDocument;
    const window = document.defaultView;
    if (!window) {
      return {
        success: false,
        frameId: options.frameId,
        platform: this.platform.name,
        error: 'EDITOR_DETACHED',
        clipboardFallback: false,
        timestamp: Date.now(),
      };
    }

    const chain = await runInsertionMethodChain(this.createMethods(), {
      element: options.element,
      document,
      window,
      text: options.text,
      source: options.source,
      selection: options.selection,
      ...(options.html !== undefined ? { html: options.html } : {}),
      ...(this.notifyClipboard ? { notifyClipboard: this.notifyClipboard } : {}),
    });

    const clipboardFallback = chain.method === 'CLIPBOARD';
    return {
      success: chain.success,
      ...(chain.method ? { methodUsed: chain.method } : {}),
      frameId: options.frameId,
      platform: this.platform.name,
      ...(chain.error ? { error: chain.error } : {}),
      clipboardFallback,
      timestamp: Date.now(),
    };
  }
}
