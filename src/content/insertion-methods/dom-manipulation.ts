import type {
  InsertionMethod,
  InsertionMethodContext,
  InsertionMethodResult,
} from '../../shared/insertion/types.ts';
import { buildFieldTextModel, domPointFromOffset, readFieldText } from '../field-text.ts';
import { applySelectionToElement, clampSelection, isInputLikeElement } from './selection.ts';

export function insertIntoInputLike(context: InsertionMethodContext): InsertionMethodResult {
  const element = context.element;
  if (!isInputLikeElement(element)) {
    return { success: false, error: 'EDITOR_UNSUPPORTED' };
  }
  if (!applySelectionToElement(context)) {
    return { success: false, error: 'SELECTION_INVALID' };
  }

  const length = element.value.length;
  const { start, end } = clampSelection(
    context.selection ?? {
      start: element.selectionStart ?? length,
      end: element.selectionEnd ?? length,
    },
    length,
  );
  const before = element.value;
  element.setRangeText(context.text, start, end, 'end');
  const expected = before.slice(0, start) + context.text + before.slice(end);
  if (element.value !== expected) {
    return { success: false, error: 'INSERTION_METHOD_FAILED' };
  }

  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  const caret = start + context.text.length;
  return { success: true, caretPosition: { start: caret, end: caret } };
}

function insertIntoContentEditable(context: InsertionMethodContext): InsertionMethodResult {
  const { element, document, window } = context;
  const before = readFieldText(element);
  const model = buildFieldTextModel(element);
  const { start, end } = clampSelection(context.selection, model.text.length);
  const startPoint = domPointFromOffset(model, start);
  const endPoint = domPointFromOffset(model, end);

  element.focus();

  const range = document.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  range.deleteContents();

  const fragment = document.createDocumentFragment();
  const inserted: Node[] = [];
  const lines = context.text.split('\n');
  for (let index = 0; index < lines.length; index++) {
    if (index > 0) {
      const br = document.createElement('br');
      fragment.appendChild(br);
      inserted.push(br);
    }
    const line = lines[index] ?? '';
    if (line.length > 0) {
      const textNode = document.createTextNode(line);
      fragment.appendChild(textNode);
      inserted.push(textNode);
    }
  }

  const last = inserted[inserted.length - 1];
  range.insertNode(fragment);

  if (last && last.parentNode) {
    const caret = document.createRange();
    caret.setStartAfter(last);
    caret.collapse(true);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(caret);
    }
  }

  element.dispatchEvent(new Event('input', { bubbles: true }));

  const after = readFieldText(element);
  if (after === before && context.text.length > 0) {
    return { success: false, error: 'INSERTION_METHOD_FAILED' };
  }
  const caretOffset = start + context.text.length;
  return { success: true, caretPosition: { start: caretOffset, end: caretOffset } };
}

/**
 * Method 2: direct DOM manipulation with selection restoration. It bypasses the
 * editor's internal command handling, so it also works for editors that reject
 * `execCommand` (Proton Mail, Zoho Mail).
 */
export function createDomManipulationMethod(priority = 2): InsertionMethod {
  return {
    type: 'DOM_MANIPULATION',
    priority,
    applicable: (context) => context.element.isConnected,
    execute: (context) => {
      if (!context.element.isConnected) {
        return Promise.resolve({ success: false, error: 'EDITOR_DETACHED' });
      }
      try {
        return Promise.resolve(
          isInputLikeElement(context.element)
            ? insertIntoInputLike(context)
            : insertIntoContentEditable(context),
        );
      } catch (error) {
        return Promise.resolve({
          success: false,
          error: error instanceof Error ? error.message : 'INSERTION_METHOD_FAILED',
        });
      }
    },
  };
}
