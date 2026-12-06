import type {
  ActiveEditorPayload,
  FramePostMessage,
  FrameReadyMessage,
  InsertionResult,
  InsertionSource,
  PlatformName,
  WebmailPlatform,
} from '../shared/insertion/types.ts';
import { isFramePostMessage, isPlatformName } from '../shared/insertion/types.ts';
import { WEBMAIL_PLATFORMS, detectPlatform } from './platform-detector.ts';
import { readFieldText } from './field-text.ts';
import type { EditableFrame } from './frame-registry.ts';
import { FrameRegistry } from './frame-registry.ts';

export interface ActiveTargetSnapshot {
  element: HTMLElement;
  selection: { start: number; end: number } | null;
  lastFocused: number;
}

export interface FrameCommunicationOptions {
  window: Window;
  document: Document;
  registry: FrameRegistry;
  selfFrameId: string;
  isTopFrame: boolean;
  getActiveTarget: () => ActiveTargetSnapshot | null;
  onInsertText: (payload: {
    text: string;
    html?: string;
    source: InsertionSource;
  }) => Promise<InsertionResult>;
  onClipboardFallback?: (message: string) => void;
  requestTimeoutMs?: number;
  queryTimeoutMs?: number;
}

interface PendingInsertion {
  frame: EditableFrame;
  resolve: (result: InsertionResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PendingQuery {
  expectedSource: Window;
  frame: EditableFrame | null;
  resolve: (payload: ActiveEditorPayload | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

function targetOrigin(origin: string): string {
  return origin.length === 0 || origin === 'null' ? '*' : origin;
}

function platformForName(name: PlatformName): WebmailPlatform | null {
  return WEBMAIL_PLATFORMS.find((platform) => platform.name === name) ?? null;
}

/**
 * Routes insertion requests between the top frame and iframe content scripts.
 *
 * Cross-origin iframes cannot be reached through the DOM, so each frame runs its
 * own content script and they exchange `postMessage` messages. Every message
 * from a known frame is checked against the registered origin and window
 * reference; unknown senders are ignored.
 */
export class FrameCommunication {
  private readonly options: FrameCommunicationOptions;
  private readonly pendingInsertions = new Map<number, PendingInsertion>();
  private readonly pendingQueries = new Map<number, PendingQuery>();
  private nextRequestId = 1;
  private started = false;

  constructor(options: FrameCommunicationOptions) {
    this.options = options;
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.options.window.addEventListener('message', this.handleMessage);
  }

  stop(): void {
    if (!this.started) {
      return;
    }
    this.started = false;
    this.options.window.removeEventListener('message', this.handleMessage);
    for (const pending of this.pendingInsertions.values()) {
      clearTimeout(pending.timer);
    }
    for (const pending of this.pendingQueries.values()) {
      clearTimeout(pending.timer);
    }
    this.pendingInsertions.clear();
    this.pendingQueries.clear();
  }

  /** Announce this frame to its parent (iframes and pop-outs). */
  sendFrameReady(payload: FrameReadyMessage['payload']): void {
    if (this.options.isTopFrame) {
      return;
    }
    const parent = this.options.window.parent;
    if (parent === this.options.window) {
      return;
    }
    this.post(parent, { type: 'FRAME_READY', payload }, '*');
  }

  async requestInsertion(
    frame: EditableFrame,
    text: string,
    html: string | undefined,
    source: InsertionSource,
  ): Promise<InsertionResult> {
    const target = frame.frameReference;
    if (!target) {
      return this.failure(frame, 'FRAME_NOT_FOUND');
    }

    const requestId = this.allocateRequestId();
    return new Promise<InsertionResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingInsertions.delete(requestId);
        resolve(this.failure(frame, 'INSERTION_METHOD_FAILED'));
      }, this.options.requestTimeoutMs ?? 5000);

      this.pendingInsertions.set(requestId, { frame, resolve, timer });
      this.post(
        target,
        {
          type: 'INSERT_TEXT',
          requestId,
          payload: {
            text,
            source,
            ...(html !== undefined ? { html } : {}),
          },
        },
        targetOrigin(frame.origin),
      );
    });
  }

  queryActiveEditor(frame: EditableFrame): Promise<ActiveEditorPayload | null> {
    const target = frame.frameReference;
    if (!target) {
      return Promise.resolve(null);
    }

    const requestId = this.allocateRequestId();
    return new Promise<ActiveEditorPayload | null>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingQueries.delete(requestId);
        resolve(null);
      }, this.options.queryTimeoutMs ?? 300);

      this.pendingQueries.set(requestId, { expectedSource: target, frame, resolve, timer });
      this.post(target, { type: 'GET_ACTIVE_EDITOR', requestId }, targetOrigin(frame.origin));
    });
  }

  /**
   * Ask a child window we have not registered yet (for example because its
   * FRAME_READY announcement fired before this frame's listener existed).
   */
  private queryUnknownFrame(target: Window): Promise<ActiveEditorPayload | null> {
    const requestId = this.allocateRequestId();
    return new Promise<ActiveEditorPayload | null>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingQueries.delete(requestId);
        resolve(null);
      }, this.options.queryTimeoutMs ?? 300);

      this.pendingQueries.set(requestId, {
        expectedSource: target,
        frame: null,
        resolve,
        timer,
      });
      this.post(target, { type: 'GET_ACTIVE_EDITOR', requestId }, '*');
    });
  }

  private childWindows(): Window[] {
    const frames = this.options.window.frames;
    const children: Window[] = [];
    for (let index = 0; index < frames.length; index++) {
      const child = frames[index];
      if (child) {
        children.push(child);
      }
    }
    return children;
  }

  private registerDiscoveredFrame(
    source: MessageEventSource,
    origin: string,
    payload: ActiveEditorPayload,
  ): EditableFrame | null {
    const existing = this.findFrameBySource(source);
    if (existing) {
      existing.lastFocused = payload.lastFocused;
      return existing;
    }

    const normalizedOrigin = origin.length > 0 ? origin : 'null';
    const frame: EditableFrame = {
      frameId: payload.frameId,
      frameReference: source as Window,
      origin: normalizedOrigin,
      isTopFrame: false,
      isCrossOrigin: normalizedOrigin !== this.options.window.location.origin,
      platform: null,
      editorElement: null,
      lastFocused: payload.lastFocused,
      isPopOut: false,
    };
    return this.options.registry.register(frame) ? frame : null;
  }

  async queryChildFrames(): Promise<Array<{ frame: EditableFrame; payload: ActiveEditorPayload }>> {
    const registered = this.options.registry
      .all()
      .filter(
        (frame) => frame.frameId !== this.options.selfFrameId && frame.frameReference !== null,
      );

    const registeredSources = new Set<MessageEventSource | null>(
      registered.map((frame) => frame.frameReference),
    );
    const unregistered = this.childWindows().filter((child) => !registeredSources.has(child));

    const results = await Promise.all([
      ...registered.map(async (frame) => ({
        frame,
        payload: await this.queryActiveEditor(frame),
      })),
      ...unregistered.map(async (child) => {
        const payload = await this.queryUnknownFrame(child);
        if (!payload) {
          return { frame: null, payload: null };
        }
        const frame =
          this.findFrameBySource(child) ?? this.registerDiscoveredFrame(child, '', payload);
        return { frame, payload };
      }),
    ]);

    return results.filter(
      (result): result is { frame: EditableFrame; payload: ActiveEditorPayload } =>
        result.frame !== null && result.payload !== null,
    );
  }

  private allocateRequestId(): number {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    if (this.nextRequestId > Number.MAX_SAFE_INTEGER) {
      this.nextRequestId = 1;
    }
    return requestId;
  }

  private post(target: Window, message: FramePostMessage, origin: string): void {
    try {
      target.postMessage(message, origin);
    } catch {
      // The frame may have navigated away between discovery and delivery.
    }
  }

  private findFrameBySource(source: MessageEventSource | null): EditableFrame | null {
    if (!source) {
      return null;
    }
    return this.options.registry.all().find((frame) => frame.frameReference === source) ?? null;
  }

  private originMatches(frame: EditableFrame, origin: string): boolean {
    return frame.origin === origin;
  }

  private failure(frame: EditableFrame, error: string): InsertionResult {
    return {
      success: false,
      frameId: frame.frameId,
      platform: frame.platform?.name ?? 'unknown',
      error,
      clipboardFallback: false,
      timestamp: Date.now(),
    };
  }

  private readonly handleMessage = (event: MessageEvent): void => {
    const data: unknown = event.data;
    if (!isFramePostMessage(data)) {
      return;
    }
    switch (data.type) {
      case 'FRAME_READY':
        this.handleFrameReady(event, data);
        break;
      case 'INSERT_TEXT':
        void this.handleInsertText(event, data);
        break;
      case 'INSERTION_RESULT':
        this.handleInsertionResult(event, data);
        break;
      case 'GET_ACTIVE_EDITOR':
        this.handleGetActiveEditor(event, data);
        break;
      case 'GET_ACTIVE_EDITOR_RESPONSE':
        this.handleActiveEditorResponse(event, data);
        break;
      case 'CLIPBOARD_FALLBACK':
        this.handleClipboardFallback(event);
        break;
    }
  };

  private handleFrameReady(event: MessageEvent, message: FrameReadyMessage): void {
    const source = event.source;
    if (!source) {
      return;
    }
    const payload = message.payload;
    const existing = this.findFrameBySource(source);

    if (existing) {
      if (!this.originMatches(existing, event.origin)) {
        return;
      }
      existing.lastFocused = payload.lastFocused ?? existing.lastFocused;
      existing.isPopOut = payload.isPopOut;
      if (payload.focused === true) {
        this.options.registry.setFocused(existing.frameId);
      }
      return;
    }

    const origin = event.origin.length > 0 ? event.origin : 'null';
    const platform =
      payload.platform !== null && isPlatformName(payload.platform)
        ? platformForName(payload.platform)
        : detectPlatformFromUrl(payload.url);

    const frame: EditableFrame = {
      frameId: payload.frameId,
      frameReference: source as Window,
      origin,
      isTopFrame: false,
      isCrossOrigin: origin !== this.options.window.location.origin,
      platform,
      editorElement: null,
      lastFocused: payload.lastFocused ?? Date.now(),
      isPopOut: payload.isPopOut,
      ...(payload.openerFrameId !== undefined ? { openerFrameId: payload.openerFrameId } : {}),
    };

    if (!this.options.registry.register(frame)) {
      return;
    }
    if (payload.focused === true) {
      this.options.registry.setFocused(frame.frameId);
    }
  }

  private async handleInsertText(
    event: MessageEvent,
    message: {
      requestId: number;
      payload: { text: string; html?: string; source: InsertionSource };
    },
  ): Promise<void> {
    if (this.options.isTopFrame || event.source !== this.options.window.parent) {
      return;
    }

    let result: InsertionResult;
    try {
      result = await this.options.onInsertText(message.payload);
    } catch (error) {
      result = {
        success: false,
        frameId: this.options.selfFrameId,
        platform: 'unknown',
        error: error instanceof Error ? error.message : 'INSERTION_METHOD_FAILED',
        clipboardFallback: false,
        timestamp: Date.now(),
      };
    }

    this.post(
      event.source,
      { type: 'INSERTION_RESULT', requestId: message.requestId, payload: result },
      targetOrigin(event.origin),
    );
  }

  private handleGetActiveEditor(event: MessageEvent, message: { requestId: number }): void {
    if (event.source !== this.options.window.parent) {
      return;
    }

    const target = this.options.getActiveTarget();
    let payload: ActiveEditorPayload | null = null;
    if (target && target.element.isConnected) {
      const text = readFieldText(target.element);
      const start = target.selection?.start ?? 0;
      const end = target.selection?.end ?? start;
      payload = {
        frameId: this.options.selfFrameId,
        hasSelection: end > start,
        selectionText: text.slice(start, end),
        caretPosition: { start, end },
        lastFocused: target.lastFocused,
      };
    }

    this.post(
      event.source,
      { type: 'GET_ACTIVE_EDITOR_RESPONSE', requestId: message.requestId, payload },
      targetOrigin(event.origin),
    );
  }

  private handleInsertionResult(
    event: MessageEvent,
    message: { requestId: number; payload: InsertionResult },
  ): void {
    const pending = this.pendingInsertions.get(message.requestId);
    if (!pending) {
      return;
    }
    if (!this.isResponseFromFrame(event, pending.frame)) {
      return;
    }
    clearTimeout(pending.timer);
    this.pendingInsertions.delete(message.requestId);
    pending.resolve(message.payload);
  }

  private handleActiveEditorResponse(
    event: MessageEvent,
    message: { requestId: number; payload: ActiveEditorPayload | null },
  ): void {
    const pending = this.pendingQueries.get(message.requestId);
    if (!pending) {
      return;
    }
    if (pending.frame) {
      if (!this.isResponseFromFrame(event, pending.frame)) {
        return;
      }
    } else if (event.source !== pending.expectedSource) {
      return;
    } else if (message.payload) {
      this.registerDiscoveredFrame(event.source, event.origin, message.payload);
    }
    clearTimeout(pending.timer);
    this.pendingQueries.delete(message.requestId);
    pending.resolve(message.payload);
  }

  private isResponseFromFrame(event: MessageEvent, frame: EditableFrame): boolean {
    return event.source === frame.frameReference && this.originMatches(frame, event.origin);
  }

  private handleClipboardFallback(event: MessageEvent): void {
    const frame = this.findFrameBySource(event.source);
    if (!frame && event.source !== this.options.window.parent) {
      return;
    }
    const data = event.data as { payload?: { message?: unknown } };
    const message = data.payload?.message;
    if (typeof message === 'string') {
      this.options.onClipboardFallback?.(message);
    }
  }
}

function detectPlatformFromUrl(url: string): WebmailPlatform | null {
  try {
    return detectPlatform(new URL(url).hostname);
  } catch {
    return null;
  }
}
