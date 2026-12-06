/**
 * Word range utilities for mapping spell-check offsets to DOM ranges.
 * Reuses the existing field-text.ts model for accurate position mapping.
 */

import type { EditableFieldElement } from '../../content/field-detector.ts';
import {
  buildFieldTextModel,
  domPointFromOffset,
  type FieldTextModel,
} from '../../content/field-text.ts';

/**
 * A word range with its DOM rectangle(s) for hit-testing.
 */
export interface WordRange {
  start: number;
  end: number;
  word: string;
  language: 'en' | 'fr';
  rects: DOMRectReadOnly[];
}

/**
 * Build a FieldTextModel for the given element.
 */
export function getFieldModel(element: EditableFieldElement): FieldTextModel {
  return buildFieldTextModel(element);
}

/**
 * Convert absolute offsets to a DOM Range.
 */
export function createRangeFromOffsets(
  model: FieldTextModel,
  start: number,
  end: number,
): Range {
  const startPoint = domPointFromOffset(model, start);
  const endPoint = domPointFromOffset(model, end);

  const range = document.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  return range;
}

/**
 * Get client rectangles for a word range.
 * For input/textarea: uses a temporary mirror approach (handled by renderer).
 * For contenteditable: uses Range.getClientRects().
 */
export function getWordRects(
  element: EditableFieldElement,
  model: FieldTextModel,
  start: number,
  end: number,
): DOMRectReadOnly[] {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    // Input/textarea rects are computed by the mirrored overlay renderer
    // This function returns empty; the renderer provides rects via its own measurement
    return [];
  }

  // Contenteditable: use Range.getClientRects()
  const range = createRangeFromOffsets(model, start, end);
  return Array.from(range.getClientRects()) as DOMRectReadOnly[];
}

/**
 * Hit-test a point against a list of word ranges.
 * Returns the matching WordRange or null.
 */
export function hitTestWordRanges(
  clientX: number,
  clientY: number,
  ranges: WordRange[],
  tolerance = 2,
): WordRange | null {
  for (const range of ranges) {
    for (const rect of range.rects) {
      if (
        clientX >= rect.left - tolerance &&
        clientX <= rect.right + tolerance &&
        clientY >= rect.top - tolerance &&
        clientY <= rect.bottom + tolerance
      ) {
        return range;
      }
    }
  }
  return null;
}

/**
 * Verify that the field text still matches the snapshot.
 * Used before applying a correction to discard stale actions.
 */
export function verifyTextSnapshot(
  element: EditableFieldElement,
  expectedText: string,
): boolean {
  const model = getFieldModel(element);
  return model.text === expectedText;
}

/**
 * Compute the next field text after replacing a range.
 */
export function computeNextText(
  currentText: string,
  start: number,
  end: number,
  replacement: string,
): string {
  return currentText.slice(0, start) + replacement + currentText.slice(end);
}