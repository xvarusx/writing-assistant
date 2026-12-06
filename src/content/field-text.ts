import type { EditableFieldElement } from './field-detector.ts';

/**
 * Shared text model for editable fields.
 *
 * The same representation MUST be used to read text, capture selection offsets
 * and write text back. Previously `extractFieldText` used `innerText` for
 * contenteditable elements while the cursor manager counted only text-node
 * lengths (`textContent` semantics). The two disagree on block boundaries
 * (`innerText` inserts `\n`, `textContent` does not), which produced wrong
 * slices and drifting carets in multi-line editors such as Gmail/Outlook.
 *
 * This module builds one canonical string for both input-like and
 * contenteditable fields and maps between string offsets and DOM points.
 */

export interface TextSegment {
  node: Text;
  /** Offset in the model text where this text node's data starts. */
  start: number;
  /** Offset in the model text where this text node's data ends. */
  end: number;
}

export interface FieldTextModel {
  root: HTMLElement;
  text: string;
  segments: TextSegment[];
  isInputLike: boolean;
}

/**
 * Elements that start a new visual line in a contenteditable region. Using a
 * static set avoids `getComputedStyle()` (and the forced layout it causes) on
 * every keystroke while still matching the markup real editors produce.
 */
const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DETAILS',
  'DIALOG',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HGROUP',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD']);

function isHiddenNode(node: Element): boolean {
  if (node.hasAttribute('hidden')) {
    return true;
  }
  if (node instanceof HTMLElement) {
    if (node.style.display === 'none' || node.style.visibility === 'hidden') {
      return true;
    }
  }
  return node.getAttribute('aria-hidden') === 'true';
}

function buildContentEditableModel(root: HTMLElement): FieldTextModel {
  let text = '';
  const segments: TextSegment[] = [];

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text;
      const data = textNode.data;
      if (data.length === 0) {
        return;
      }
      const start = text.length;
      text += data;
      segments.push({ node: textNode, start, end: text.length });
      return;
    }

    if (!(node instanceof Element)) {
      return;
    }

    if (node !== root) {
      const tag = node.tagName;
      if (SKIPPED_TAGS.has(tag) || isHiddenNode(node)) {
        return;
      }
      if (tag === 'BR') {
        text += '\n';
        return;
      }
      // Separate sibling blocks with a newline, matching how the content is
      // visually laid out. Do not add a trailing newline after the last block.
      if (BLOCK_TAGS.has(tag) && text.length > 0 && !text.endsWith('\n')) {
        text += '\n';
      }
    }

    for (const child of Array.from(node.childNodes)) {
      walk(child);
    }
  };

  walk(root);

  return { root, text, segments, isInputLike: false };
}

export function buildFieldTextModel(element: EditableFieldElement): FieldTextModel {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return {
      root: element,
      text: element.value,
      segments: [],
      isInputLike: true,
    };
  }
  return buildContentEditableModel(element);
}

export function readFieldText(element: EditableFieldElement): string {
  return buildFieldTextModel(element).text;
}

function firstSegmentWithin(model: FieldTextModel, node: Node): TextSegment | null {
  for (const segment of model.segments) {
    if (segment.node === node || node.contains(segment.node)) {
      return segment;
    }
  }
  return null;
}

/** Convert a DOM boundary point to an offset in the model string. */
export function offsetFromDomPoint(model: FieldTextModel, container: Node, offset: number): number {
  if (container.nodeType === Node.TEXT_NODE) {
    const textNode = container as Text;
    for (const segment of model.segments) {
      if (segment.node === textNode) {
        const length = segment.end - segment.start;
        return segment.start + Math.max(0, Math.min(offset, length));
      }
    }
    return model.text.length;
  }

  if (!(container instanceof Element)) {
    return model.text.length;
  }

  const childNodes = Array.from(container.childNodes);
  const startIndex = Math.max(0, Math.min(offset, childNodes.length));
  for (let index = startIndex; index < childNodes.length; index++) {
    const child = childNodes[index];
    if (!child) {
      continue;
    }
    const found = firstSegmentWithin(model, child);
    if (found) {
      return found.start;
    }
  }

  let end = 0;
  for (const segment of model.segments) {
    if (container.contains(segment.node)) {
      end = segment.end;
    }
  }
  return end;
}

/** Convert an offset in the model string to a DOM boundary point. */
export function domPointFromOffset(
  model: FieldTextModel,
  charOffset: number,
): { node: Node; offset: number } {
  const target = Math.max(0, charOffset);
  if (model.segments.length === 0) {
    return { node: model.root, offset: 0 };
  }

  for (const segment of model.segments) {
    if (target <= segment.end) {
      const length = segment.end - segment.start;
      return {
        node: segment.node,
        offset: Math.max(0, Math.min(target - segment.start, length)),
      };
    }
  }

  const last = model.segments[model.segments.length - 1];
  if (!last) {
    return { node: model.root, offset: 0 };
  }
  return { node: last.node, offset: last.end - last.start };
}

function dispatchInputEvent(element: EditableFieldElement, data: string): void {
  element.dispatchEvent(new Event('input', { bubbles: true }));
  if (data.length > 0) {
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function tryExecCommand(command: 'insertText' | 'delete', value?: string): boolean {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- execCommand is deprecated but needed for native undo
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') {
    return false;
  }
  try {
    // execCommand is deprecated but remains the only cross-browser way to edit
    // a field programmatically while preserving the native undo stack.
    /* eslint-disable @typescript-eslint/no-deprecated */
    return value === undefined
      ? document.execCommand(command, false)
      : document.execCommand(command, false, value);
    /* eslint-enable @typescript-eslint/no-deprecated */
  } catch {
    return false;
  }
}

/**
 * Replace `[start, end)` in a field while preserving the native undo stack and,
 * for contenteditable fields, the surrounding formatting.
 */
export function replaceFieldRange(
  element: EditableFieldElement,
  start: number,
  end: number,
  replacement: string,
  fullNextText: string,
): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.focus();
    const length = element.value.length;
    const safeStart = Math.max(0, Math.min(start, length));
    const safeEnd = Math.max(safeStart, Math.min(end, length));

    element.setSelectionRange(safeStart, safeEnd);
    const commandSucceeded =
      replacement.length === 0 && safeStart !== safeEnd
        ? tryExecCommand('delete')
        : tryExecCommand('insertText', replacement);
    if (commandSucceeded) {
      return true;
    }

    element.setRangeText(replacement, safeStart, safeEnd, 'end');
    dispatchInputEvent(element, replacement);
    return true;
  }

  const model = buildContentEditableModel(element);
  const startPoint = domPointFromOffset(model, start);
  const endPoint = domPointFromOffset(model, end);

  element.focus();
  const selection = typeof window !== 'undefined' ? window.getSelection() : null;
  if (selection) {
    const range = document.createRange();
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  const commandSucceeded =
    replacement.length === 0 && start !== end
      ? tryExecCommand('delete')
      : tryExecCommand('insertText', replacement);
  if (commandSucceeded && buildContentEditableModel(element).text === fullNextText) {
    return true;
  }

  // Last-resort fallback: keep the text correct even if the browser refused the
  // edit command. This flattens formatting, but it is better than a silent
  // mismatch between the field and the suggestion the user accepted.
  element.textContent = fullNextText;
  dispatchInputEvent(element, fullNextText);
  return true;
}

/**
 * Write `nextText` into a field, touching only the changed span so that the
 * rest of the content (and its formatting) is preserved.
 */
export function writeFieldText(element: EditableFieldElement, nextText: string): boolean {
  const current = readFieldText(element);
  if (current === nextText) {
    return false;
  }

  const maxPrefix = Math.min(current.length, nextText.length);
  let prefix = 0;
  while (prefix < maxPrefix && current[prefix] === nextText[prefix]) {
    prefix++;
  }

  const maxSuffix = Math.min(current.length - prefix, nextText.length - prefix);
  let suffix = 0;
  while (
    suffix < maxSuffix &&
    current[current.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]
  ) {
    suffix++;
  }

  const replacement = nextText.slice(prefix, nextText.length - suffix);
  return replaceFieldRange(element, prefix, current.length - suffix, replacement, nextText);
}

/**
 * Replace a word range in an editable element while preserving caret/selection.
 * @param element - The editable element
 * @param startOffset - Start of word range
 * @param endOffset - End of word range
 * @param replacement - Replacement text
 * @param originalText - Original text (for validation)
 * @returns True if replacement succeeded
 */
export function replaceWordAtCaret(
  element: EditableFieldElement,
  startOffset: number,
  endOffset: number,
  replacement: string,
  originalText: string,
): boolean {
  // Validate the original text matches
  const current = readFieldText(element);
  if (current.slice(startOffset, endOffset) !== originalText) {
    return false; // Text has changed since the word was detected
  }

  // For input/textarea, use setRangeText which preserves native undo
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.focus();
    const length = element.value.length;
    const safeStart = Math.max(0, Math.min(startOffset, length));
    const safeEnd = Math.max(safeStart, Math.min(endOffset, length));

    element.setSelectionRange(safeStart, safeEnd);
    const commandSucceeded =
      replacement.length === 0 && safeStart !== safeEnd
        ? tryExecCommand('delete')
        : tryExecCommand('insertText', replacement);
    if (commandSucceeded) {
      return true;
    }

    element.setRangeText(replacement, safeStart, safeEnd, 'end');
    dispatchInputEvent(element, replacement);
    return true;
  }

  // For contenteditable, use Range/Selection API
  const model = buildContentEditableModel(element);
  const startPoint = domPointFromOffset(model, startOffset);
  const endPoint = domPointFromOffset(model, endOffset);

  element.focus();
  const selection = typeof window !== 'undefined' ? window.getSelection() : null;
  if (selection) {
    const range = document.createRange();
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  const commandSucceeded =
    replacement.length === 0 && startOffset !== endOffset
      ? tryExecCommand('delete')
      : tryExecCommand('insertText', replacement);
  if (commandSucceeded) {
    return true;
  }

  // Last-resort fallback
  const fullNextText = current.slice(0, startOffset) + replacement + current.slice(endOffset);
  element.textContent = fullNextText;
  dispatchInputEvent(element, fullNextText);
  return true;
}

/**
 * Restore original word (for undo)
 * @param element - The editable element
 * @param startOffset - Start of word range
 * @param endOffset - End of word range
 * @param originalText - Original text to restore
 * @returns True if restoration succeeded
 */
export function restoreWord(
  element: EditableFieldElement,
  startOffset: number,
  endOffset: number,
  originalText: string,
): boolean {
  // For undo, we replace the current word with the original
  return replaceWordAtCaret(
    element,
    startOffset,
    endOffset,
    originalText,
    readFieldText(element).slice(startOffset, endOffset),
  );
}
