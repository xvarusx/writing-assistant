import type { InsertionMethodContext, SelectionRange } from '../../shared/insertion/types.ts';
import { buildFieldTextModel, domPointFromOffset } from '../field-text.ts';

export function isInputLikeElement(
  element: HTMLElement,
): element is HTMLInputElement | HTMLTextAreaElement {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
}

export function clampSelection(
  selection: SelectionRange | null,
  length: number,
): { start: number; end: number } {
  const rawStart = selection?.start ?? length;
  const rawEnd = selection?.end ?? rawStart;
  const start = Math.max(0, Math.min(rawStart, length));
  const end = Math.max(start, Math.min(rawEnd, length));
  return { start, end };
}

/**
 * Restore the captured caret/selection inside the target element so the
 * insertion command acts on the user's last position even after the popup stole
 * focus. Uses the frame-local document/window so it also works inside iframes.
 */
export function applySelectionToElement(context: InsertionMethodContext): boolean {
  const { element, document, window, selection } = context;

  if (isInputLikeElement(element)) {
    const length = element.value.length;
    const { start, end } = clampSelection(
      selection ?? {
        start: element.selectionStart ?? length,
        end: element.selectionEnd ?? length,
      },
      length,
    );
    element.focus();
    try {
      element.setSelectionRange(start, end);
      return true;
    } catch {
      return false;
    }
  }

  const model = buildFieldTextModel(element);
  const { start, end } = clampSelection(selection, model.text.length);
  const startPoint = domPointFromOffset(model, start);
  const endPoint = domPointFromOffset(model, end);

  element.focus();
  const domSelection = window.getSelection();
  if (!domSelection) {
    return false;
  }
  const range = document.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  domSelection.removeAllRanges();
  domSelection.addRange(range);
  return true;
}
