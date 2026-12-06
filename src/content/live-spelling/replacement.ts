/**
 * Apply a spelling correction to a field.
 * Verifies the text hasn't changed since the menu opened, then replaces
 * only the targeted word range using the existing replaceFieldRange.
 */

import type { EditableFieldElement } from '../field-detector.ts';
import { readFieldText, replaceFieldRange } from '../field-text.ts';

/**
 * Apply a spelling correction.
 * Returns true if the correction was applied successfully.
 */
export async function applyCorrection(
  element: EditableFieldElement,
  start: number,
  end: number,
  suggestion: string,
  expectedText: string,
): Promise<boolean> {
  // Verify the field is still connected
  if (!element.isConnected) return false;

  // Re-read current text and verify it matches the snapshot
  const currentText = readFieldText(element);
  if (currentText !== expectedText) {
    // Text has changed - stale action, discard
    return false;
  }

  // Verify the range still contains the expected word
  const currentWord = currentText.slice(start, end);
  const expectedWord = expectedText.slice(start, end);
  if (currentWord !== expectedWord) {
    // Range content has shifted - discard
    return false;
  }

  // Compute the next text
  const nextText = currentText.slice(0, start) + suggestion + currentText.slice(end);

  // Apply the replacement using the shared utility
  // This uses execCommand('insertText') first to preserve native undo
  const success = replaceFieldRange(element, start, end, suggestion, nextText);

  if (success) {
    // Dispatch input events to notify the page
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  return success;
}

/**
 * Verify that a field's text matches an expected snapshot.
 */
export function verifySnapshot(
  element: EditableFieldElement,
  expectedText: string,
): boolean {
  return readFieldText(element) === expectedText;
}

/**
 * Compute the next text after a replacement.
 */
export function computeNextText(
  currentText: string,
  start: number,
  end: number,
  replacement: string,
): string {
  return currentText.slice(0, start) + replacement + currentText.slice(end);
}