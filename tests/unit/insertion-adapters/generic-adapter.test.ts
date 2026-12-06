// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { GenericAdapter } from '../../../src/content/insertion-adapters/generic-adapter.ts';
import { readFieldText } from '../../../src/content/field-text.ts';

describe('GenericAdapter', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('detects a focused textarea', () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'Hello';
    document.body.appendChild(textarea);
    textarea.focus();

    expect(new GenericAdapter().detectEditor(document)).toBe(textarea);
  });

  it('inserts into a textarea at the caret', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'Hello world';
    document.body.appendChild(textarea);

    const result = await new GenericAdapter().insertText({
      element: textarea,
      text: 'AI ',
      source: 'caret',
      selection: { start: 6, end: 6 },
      frameId: 'generic-frame',
    });

    expect(result.success).toBe(true);
    expect(result.platform).toBe('unknown');
    expect(textarea.value).toBe('Hello AI world');
  });

  it('inserts into a generic contenteditable', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'Hello';
    document.body.appendChild(editor);

    const result = await new GenericAdapter().insertText({
      element: editor,
      text: ' world',
      source: 'caret',
      selection: { start: 5, end: 5 },
      frameId: 'generic-frame',
    });

    expect(result.success).toBe(true);
    expect(readFieldText(editor)).toBe('Hello world');
  });
});
