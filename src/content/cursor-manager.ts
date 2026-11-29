import type { EditableFieldElement } from './field-detector.ts';
import {
  buildFieldTextModel,
  domPointFromOffset,
  offsetFromDomPoint,
} from './field-text.ts';

export type SelectionDirection = 'forward' | 'backward' | 'none';

export interface SelectionSnapshot {
  start: number;
  end: number;
  direction: SelectionDirection;
  isFocused: boolean;
}

function isElementFocused(element: EditableFieldElement): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const active = document.activeElement;
  return active === element || (active !== null && element.contains(active));
}

export function captureSelection(element: EditableFieldElement): SelectionSnapshot | null {
  const isFocused = isElementFocused(element);

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    try {
      const start = element.selectionStart;
      const end = element.selectionEnd;
      if (typeof start !== 'number' || typeof end !== 'number') {
        return null;
      }
      const rawDir = element.selectionDirection;
      const direction: SelectionDirection =
        rawDir === 'forward' || rawDir === 'backward' || rawDir === 'none' ? rawDir : 'none';
      return { start, end, direction, isFocused };
    } catch {
      return null;
    }
  }

  const selection = typeof window !== 'undefined' ? window.getSelection() : null;
  if (!selection || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    return null;
  }

  const model = buildFieldTextModel(element);
  return {
    start: offsetFromDomPoint(model, range.startContainer, range.startOffset),
    end: offsetFromDomPoint(model, range.endContainer, range.endOffset),
    direction: 'forward',
    isFocused,
  };
}

export function mapOffsetAcrossEdit(offset: number, original: string, corrected: string): number {
  const origLen = original.length;
  const corrLen = corrected.length;
  const clamped = Math.max(0, Math.min(offset, origLen));
  if (original === corrected) {
    return clamped;
  }

  // 1. Common prefix
  let p = 0;
  while (p < origLen && p < corrLen && original[p] === corrected[p]) {
    p++;
  }
  if (clamped <= p) {
    return clamped;
  }

  // 2. Common suffix
  let s = 0;
  while (
    s < origLen - p &&
    s < corrLen - p &&
    original[origLen - 1 - s] === corrected[corrLen - 1 - s]
  ) {
    s++;
  }
  if (clamped >= origLen - s) {
    return corrLen - (origLen - clamped);
  }

  // 3. Middle span alignment
  const origMid = original.slice(p, origLen - s);
  const corrMid = corrected.slice(p, corrLen - s);
  const targetRel = clamped - p;
  const m = origMid.length;
  const n = corrMid.length;

  if (m * n > 500_000 || m === 0 || n === 0) {
    const ratio = m > 0 ? targetRel / m : 0;
    return p + Math.round(ratio * n);
  }

  // LCS dynamic programming with flat array for type safety and speed
  const stride = n + 1;
  const dp = new Uint16Array((m + 1) * stride);
  for (let i = 1; i <= m; i++) {
    const ch1 = origMid[i - 1];
    const rowOffset = i * stride;
    const prevRowOffset = (i - 1) * stride;
    for (let j = 1; j <= n; j++) {
      if (ch1 === corrMid[j - 1]) {
        dp[rowOffset + j] = (dp[prevRowOffset + j - 1] ?? 0) + 1;
      } else {
        const top = dp[prevRowOffset + j] ?? 0;
        const left = dp[rowOffset + j - 1] ?? 0;
        dp[rowOffset + j] = top >= left ? top : left;
      }
    }
  }

  // Backtrack matched pairs
  const origToCorr = new Map<number, number>();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    const currOffset = i * stride;
    const prevOffset = (i - 1) * stride;
    if (origMid[i - 1] === corrMid[j - 1]) {
      origToCorr.set(i - 1, j - 1);
      i--;
      j--;
    } else {
      const top = dp[prevOffset + j] ?? 0;
      const left = dp[currOffset + j - 1] ?? 0;
      if (top >= left) {
        i--;
      } else {
        j--;
      }
    }
  }

  if (origToCorr.has(targetRel)) {
    return p + (origToCorr.get(targetRel) ?? 0);
  }

  let prevOrig = -1;
  let prevCorr = -1;
  for (let k = targetRel - 1; k >= 0; k--) {
    if (origToCorr.has(k)) {
      prevOrig = k;
      prevCorr = origToCorr.get(k) ?? -1;
      break;
    }
  }

  let nextOrig = m;
  let nextCorr = n;
  for (let k = targetRel; k < m; k++) {
    if (origToCorr.has(k)) {
      nextOrig = k;
      nextCorr = origToCorr.get(k) ?? n;
      break;
    }
  }

  const baseCorr = prevCorr >= 0 ? prevCorr + 1 : 0;
  const origDelta = nextOrig - (prevCorr >= 0 ? prevOrig + 1 : 0);
  const corrDelta = nextCorr - baseCorr;
  const relDelta = targetRel - (prevCorr >= 0 ? prevOrig + 1 : 0);

  if (origDelta <= 0) {
    return p + baseCorr;
  }
  const mappedRel = baseCorr + Math.round((relDelta / origDelta) * corrDelta);
  return p + Math.max(0, Math.min(mappedRel, n));
}

export function mapSelectionSnapshot(
  snapshot: SelectionSnapshot,
  original: string,
  corrected: string,
): SelectionSnapshot {
  const mappedStart = mapOffsetAcrossEdit(snapshot.start, original, corrected);
  const mappedEnd = mapOffsetAcrossEdit(snapshot.end, original, corrected);
  return {
    start: Math.min(mappedStart, mappedEnd),
    end: Math.max(mappedStart, mappedEnd),
    direction: snapshot.direction,
    isFocused: snapshot.isFocused,
  };
}

export function restoreSelection(
  element: EditableFieldElement,
  snapshot: SelectionSnapshot | null,
): void {
  if (!snapshot || !snapshot.isFocused || !isElementFocused(element)) {
    return;
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const maxLen = element.value.length;
    const start = Math.max(0, Math.min(snapshot.start, maxLen));
    const end = Math.max(start, Math.min(snapshot.end, maxLen));
    try {
      element.setSelectionRange(start, end, snapshot.direction);
    } catch {
      // Ignore input types that reject selection restoration.
    }
    return;
  }

  const selection = typeof window !== 'undefined' ? window.getSelection() : null;
  if (!selection) {
    return;
  }

  const model = buildFieldTextModel(element);
  const startPoint = domPointFromOffset(model, snapshot.start);
  const endPoint = domPointFromOffset(model, snapshot.end);
  const range = document.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  selection.removeAllRanges();
  selection.addRange(range);
}
