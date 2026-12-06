/**
 * Shared contracts for reliable AI text insertion into webmail editors.
 *
 * These types are the runtime source of truth for the insertion pipeline. They
 * mirror `specs/003-webmail-ai-insertion/contracts/insertion-messages.ts` but
 * live under `src/` so the extension bundle does not depend on spec files.
 */

export type PlatformName = 'gmail' | 'outlook' | 'yahoo' | 'proton' | 'zoho' | 'unknown';

export type InsertionMethodType =
  | 'EXEC_COMMAND'
  | 'INSERT_TEXT_API'
  | 'DOM_MANIPULATION'
  | 'PLATFORM_API'
  | 'CLIPBOARD';

export type InsertionSource = 'caret' | 'selection';

export interface CaretPosition {
  start: number;
  end: number;
}

export interface SelectionRange {
  start: number;
  end: number;
}

export interface EditorInfo {
  tagName: string;
  className: string;
  isContentEditable: boolean;
}

export interface InsertionResult {
  success: boolean;
  methodUsed?: InsertionMethodType;
  frameId: string;
  platform: PlatformName;
  error?: string;
  clipboardFallback: boolean;
  timestamp: number;
}

export interface WebmailPlatform {
  name: PlatformName;
  hostnamePatterns: string[];
  domMarkers: string[];
  iframeSelectors: string[];
  insertionMethodPriority: InsertionMethodType[];
  frameCommunicationStrategy: 'direct' | 'postMessage' | 'opener';
}

/**
 * Context handed to a single insertion method. `selection` is captured when the
 * editor was focused so insertion still targets the right range after the user
 * clicks the extension popup and the page editor loses focus.
 */
export interface InsertionMethodContext {
  element: HTMLElement;
  document: Document;
  window: Window;
  text: string;
  html?: string;
  source: InsertionSource;
  selection: SelectionRange | null;
  notifyClipboard?: (message: string) => void;
}

export interface InsertionMethodResult {
  success: boolean;
  error?: string;
  caretPosition?: CaretPosition;
}

export interface InsertionMethod {
  type: InsertionMethodType;
  priority: number;
  applicable: (context: InsertionMethodContext) => boolean;
  execute: (context: InsertionMethodContext) => Promise<InsertionMethodResult>;
}

export interface InsertionMethodChainResult {
  success: boolean;
  method?: InsertionMethodType;
  caretPosition?: CaretPosition;
  error?: string;
}

// ============================================================================
// Wire messages (postMessage between frames and runtime triggers)
// ============================================================================

export interface InsertTextMessage {
  type: 'INSERT_TEXT';
  requestId: number;
  payload: {
    text: string;
    html?: string;
    source: InsertionSource;
  };
}

export interface InsertionResultMessage {
  type: 'INSERTION_RESULT';
  requestId: number;
  payload: InsertionResult;
}

export interface FrameReadyMessage {
  type: 'FRAME_READY';
  payload: {
    frameId: string;
    url: string;
    origin: string;
    platform: PlatformName | null;
    editorInfo: EditorInfo | null;
    isPopOut: boolean;
    openerFrameId?: string;
    lastFocused?: number;
    focused?: boolean;
  };
}

export interface GetActiveEditorMessage {
  type: 'GET_ACTIVE_EDITOR';
  requestId: number;
}

export interface ActiveEditorPayload {
  frameId: string;
  hasSelection: boolean;
  selectionText: string;
  caretPosition: CaretPosition | null;
  lastFocused: number;
}

export interface GetActiveEditorResponseMessage {
  type: 'GET_ACTIVE_EDITOR_RESPONSE';
  requestId: number;
  payload: ActiveEditorPayload | null;
}

export interface ClipboardFallbackMessage {
  type: 'CLIPBOARD_FALLBACK';
  payload: {
    text: string;
    message: string;
  };
}

export type FramePostMessage =
  | InsertTextMessage
  | InsertionResultMessage
  | FrameReadyMessage
  | GetActiveEditorMessage
  | GetActiveEditorResponseMessage
  | ClipboardFallbackMessage;

// ============================================================================
// Validation helpers
// ============================================================================

const FRAME_POST_MESSAGE_TYPES = new Set<string>([
  'INSERT_TEXT',
  'INSERTION_RESULT',
  'FRAME_READY',
  'GET_ACTIVE_EDITOR',
  'GET_ACTIVE_EDITOR_RESPONSE',
  'CLIPBOARD_FALLBACK',
]);

const PLATFORM_NAMES = new Set<string>([
  'gmail',
  'outlook',
  'yahoo',
  'proton',
  'zoho',
  'unknown',
]);

export function isPlatformName(value: unknown): value is PlatformName {
  return typeof value === 'string' && PLATFORM_NAMES.has(value);
}

export function isInsertionSource(value: unknown): value is InsertionSource {
  return value === 'caret' || value === 'selection';
}

export function isFramePostMessage(value: unknown): value is FramePostMessage {
  if (!isRecord(value) || typeof value['type'] !== 'string') {
    return false;
  }
  if (!FRAME_POST_MESSAGE_TYPES.has(value['type'])) {
    return false;
  }
  if (value['type'] === 'INSERT_TEXT') {
    return (
      typeof value['requestId'] === 'number' &&
      Number.isSafeInteger(value['requestId']) &&
      isRecord(value['payload']) &&
      typeof value['payload']['text'] === 'string' &&
      isInsertionSource(value['payload']['source'])
    );
  }
  if (value['type'] === 'INSERTION_RESULT') {
    return (
      typeof value['requestId'] === 'number' &&
      Number.isSafeInteger(value['requestId']) &&
      isInsertionResult(value['payload'])
    );
  }
  if (value['type'] === 'FRAME_READY') {
    return isRecord(value['payload']) && typeof value['payload']['frameId'] === 'string';
  }
  if (value['type'] === 'GET_ACTIVE_EDITOR') {
    return typeof value['requestId'] === 'number' && Number.isSafeInteger(value['requestId']);
  }
  if (value['type'] === 'GET_ACTIVE_EDITOR_RESPONSE') {
    return typeof value['requestId'] === 'number' && Number.isSafeInteger(value['requestId']);
  }
  // CLIPBOARD_FALLBACK
  return isRecord(value['payload']) && typeof value['payload']['message'] === 'string';
}

export function isInsertionResult(value: unknown): value is InsertionResult {
  return (
    isRecord(value) &&
    typeof value['success'] === 'boolean' &&
    typeof value['frameId'] === 'string' &&
    isPlatformName(value['platform']) &&
    typeof value['clipboardFallback'] === 'boolean' &&
    typeof value['timestamp'] === 'number'
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
