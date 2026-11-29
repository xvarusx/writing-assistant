// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  captureSelection,
  mapOffsetAcrossEdit,
  mapSelectionSnapshot,
  restoreSelection,
} from '../../src/content/cursor-manager.ts';

describe('cursor-manager offset mapping', () => {
  it('preserves caret before edit, shifts caret after edit, and keeps end-of-text at end', () => {
    const original = 'Hello, I am very intersted in this.';
    const corrected = 'Hello, I am very interested in this.';

    // Before "intersted"
    expect(mapOffsetAcrossEdit(5, original, corrected)).toBe(5);
    // After "intersted" (at "in")
    expect(mapOffsetAcrossEdit(29, original, corrected)).toBe(30);
    // At end of string
    expect(mapOffsetAcrossEdit(original.length, original, corrected)).toBe(corrected.length);
  });

  it('maps selection ranges across corrections', () => {
    const original = 'Bonjour je suis tres interesse.';
    const corrected = 'Bonjour, je suis très intéressé.';
    const mapped = mapSelectionSnapshot(
      {
        start: 16,
        end: original.length,
        direction: 'forward',
        isFocused: true,
      },
      original,
      corrected,
    );

    expect(mapped.start).toBe(17);
    expect(mapped.end).toBe(corrected.length);
  });
});

describe('cursor-manager DOM capture & restore', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('captures and restores selection in focused textarea without stealing focus when unfocused', () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'Hello world today';
    const other = document.createElement('input');
    document.body.append(textarea, other);

    textarea.focus();
    textarea.setSelectionRange(6, 11, 'forward');

    const snapshot = captureSelection(textarea);
    expect(snapshot).toEqual({
      start: 6,
      end: 11,
      direction: 'forward',
      isFocused: true,
    });

    textarea.value = 'Hello universe today';
    if (snapshot) {
      restoreSelection(textarea, { ...snapshot, start: 6, end: 14 });
    }
    expect(textarea.selectionStart).toBe(6);
    expect(textarea.selectionEnd).toBe(14);

    // Move focus away: restoreSelection must not steal focus or throw.
    other.focus();
    if (snapshot) {
      restoreSelection(textarea, { ...snapshot, start: 0, end: 2 });
    }
    expect(document.activeElement).toBe(other);
  });

  it('captures and restores character offsets inside contenteditable across multiple text nodes', () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.tabIndex = 0;
    editor.append(document.createTextNode('Hello '), document.createTextNode('world!'));
    document.body.appendChild(editor);

    editor.focus();
    const selection = window.getSelection();
    expect(selection).not.toBeNull();
    const secondNode = editor.childNodes[1];
    expect(secondNode).toBeDefined();

    if (selection && secondNode) {
      const range = document.createRange();
      range.setStart(secondNode, 2); // "Hello wo|rld!" => offset 8
      range.setEnd(secondNode, 5); // "Hello world|!" => offset 11
      selection.removeAllRanges();
      selection.addRange(range);

      const captured = captureSelection(editor);
      expect(captured).toMatchObject({ start: 8, end: 11, isFocused: true });

      editor.textContent = 'Hello universe!';
      restoreSelection(editor, { start: 6, end: 14, direction: 'forward', isFocused: true });

      const restored = captureSelection(editor);
      expect(restored).toMatchObject({ start: 6, end: 14, isFocused: true });
    }
  });
});
