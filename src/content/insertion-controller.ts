import type {
  InsertionResult,
  SelectionRange,
  WebmailPlatform,
} from '../shared/insertion/types.ts';
import { captureSelection } from './cursor-manager.ts';
import type { EditableFrame, FrameRegistry } from './frame-registry.ts';
import type { ActiveTargetSnapshot, FrameCommunication } from './frame-communication.ts';
import { detectPlatform } from './platform-detector.ts';
import { createAdapter } from './insertion-adapters/index.ts';
import { copyTextToClipboard } from './insertion-methods/clipboard-fallback.ts';

export interface InsertionControllerOptions {
  window: Window;
  document: Document;
  registry: FrameRegistry;
  communication: FrameCommunication;
  selfFrameId: string;
  getActiveTarget: () => ActiveTargetSnapshot | null;
  notifyClipboard?: (message: string) => void;
  platform?: WebmailPlatform | null;
  isEnabled?: () => boolean;
}

type InsertionTarget =
  | { kind: 'local'; target: ActiveTargetSnapshot; lastFocused: number }
  | { kind: 'remote'; frame: EditableFrame; lastFocused: number };

/**
 * Orchestrates the insertion pipeline: find the frame that most recently held a
 * focused editor, pick its platform adapter, then run the fallback chain.
 */
export class InsertionController {
  private readonly options: InsertionControllerOptions;

  constructor(options: InsertionControllerOptions) {
    this.options = options;
  }

  async insertText(text: string, html?: string): Promise<InsertionResult> {
    if (!this.enabled()) {
      return this.disabledResult();
    }
    if (this.options.window !== this.options.window.top) {
      return this.insertLocal(text, html, this.options.getActiveTarget());
    }

    const target = await this.findTarget();
    if (!target) {
      return this.copyOnly(text);
    }
    if (target.kind === 'local') {
      return this.insertLocal(text, html, target.target);
    }

    return this.options.communication.requestInsertion(target.frame, text, html, 'caret');
  }

  /**
   * Insert into the editor tracked by this frame, without asking sibling or
   * child frames. Used when the top frame forwards an INSERT_TEXT request to an
   * iframe content script.
   */
  async insertInActiveEditor(text: string, html?: string): Promise<InsertionResult> {
    if (!this.enabled()) {
      return this.disabledResult();
    }
    return this.insertLocal(text, html, this.options.getActiveTarget());
  }

  getTargetElement(): HTMLElement | null {
    const target = this.options.getActiveTarget();
    return target && target.element.isConnected ? target.element : null;
  }

  /**
   * Insert into a specific editor in this frame. Used by the popup draft flow,
   * where the compose body is known and must receive the body text even if the
   * user last focused another field.
   */
  async insertIntoElement(
    element: HTMLElement,
    text: string,
    html?: string,
  ): Promise<InsertionResult> {
    if (!this.enabled()) {
      return this.disabledResult();
    }
    const snapshot = captureSelection(element);
    return this.insertLocal(text, html, {
      element,
      selection: snapshot?.isFocused ? { start: snapshot.start, end: snapshot.end } : null,
      lastFocused: Date.now(),
    });
  }

  private async findTarget(): Promise<InsertionTarget | null> {
    const local = this.options.getActiveTarget();
    const localTarget = local && local.element.isConnected ? local : null;

    const remote = await this.options.communication.queryChildFrames();

    let best: InsertionTarget | null = localTarget
      ? { kind: 'local', target: localTarget, lastFocused: localTarget.lastFocused }
      : null;

    for (const entry of remote) {
      const lastFocused = entry.payload.lastFocused;
      if (!best || lastFocused > best.lastFocused) {
        best = { kind: 'remote', frame: entry.frame, lastFocused };
      }
    }

    return best;
  }

  private async insertLocal(
    text: string,
    html: string | undefined,
    target: ActiveTargetSnapshot | null,
  ): Promise<InsertionResult> {
    if (!target || !target.element.isConnected) {
      return this.copyOnly(text);
    }

    const platform = this.platform();
    const adapter = createAdapter(platform, this.options.notifyClipboard);
    const selection: SelectionRange | null = target.selection;

    return adapter.insertText({
      element: target.element,
      text,
      ...(html !== undefined ? { html } : {}),
      source: this.sourceFor(target.element, selection),
      selection,
      frameId: this.options.selfFrameId,
    });
  }

  private async copyOnly(text: string): Promise<InsertionResult> {
    const copied = await copyTextToClipboard(this.options.window, this.options.document, text);
    if (copied) {
      this.options.notifyClipboard?.('AI text copied to clipboard. Paste with Ctrl/Cmd+V.');
    }
    const platform = this.platform();
    return {
      success: copied,
      ...(copied ? { methodUsed: 'CLIPBOARD' as const } : {}),
      frameId: this.options.selfFrameId,
      platform: platform?.name ?? 'unknown',
      ...(copied ? {} : { error: 'CLIPBOARD_WRITE_FAILED' }),
      clipboardFallback: copied,
      timestamp: Date.now(),
    };
  }

  private sourceFor(
    element: HTMLElement | null,
    selection: SelectionRange | null,
  ): 'caret' | 'selection' {
    if (selection && selection.end > selection.start) {
      return 'selection';
    }
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      const start = element.selectionStart ?? 0;
      const end = element.selectionEnd ?? start;
      return end > start ? 'selection' : 'caret';
    }
    return 'caret';
  }

  private enabled(): boolean {
    return this.options.isEnabled?.() ?? true;
  }

  private disabledResult(): InsertionResult {
    return {
      success: false,
      frameId: this.options.selfFrameId,
      platform: this.platform()?.name ?? 'unknown',
      error: 'INSERTION_DISABLED',
      clipboardFallback: false,
      timestamp: Date.now(),
    };
  }

  private platform(): WebmailPlatform | null {
    if (this.options.platform !== undefined) {
      return this.options.platform;
    }
    return detectPlatform(this.options.window.location.hostname);
  }
}
