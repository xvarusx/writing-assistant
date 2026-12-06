// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { GmailAdapter } from '../../../src/content/insertion-adapters/gmail-adapter.ts';
import { readFieldText } from '../../../src/content/field-text.ts';

function createGmailEditor(text: string): HTMLDivElement {
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('g_editable', 'true');
  editor.setAttribute('role', 'textbox');
  editor.textContent = text;
  document.body.appendChild(editor);
  return editor;
}

describe('GmailAdapter', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('detects the Gmail compose editor', () => {
    const editor = createGmailEditor('Hello');
    const adapter = new GmailAdapter();

    expect(adapter.detectEditor(document)).toBe(editor);
    expect(adapter.platform.name).toBe('gmail');
  });

  it('inserts text at the caret and reports the method used', async () => {
    const editor = createGmailEditor('Hello world');
    const adapter = new GmailAdapter();

    const result = await adapter.insertText({
      element: editor,
      text: 'AI ',
      source: 'caret',
      selection: { start: 6, end: 6 },
      frameId: 'frame-1',
    });

    expect(result.success).toBe(true);
    expect(result.platform).toBe('gmail');
    expect(result.frameId).toBe('frame-1');
    expect(result.methodUsed).toBe('DOM_MANIPULATION');
    expect(result.clipboardFallback).toBe(false);
    expect(readFieldText(editor)).toBe('Hello AI world');
  });

  it('replaces the current selection', async () => {
    const editor = createGmailEditor('Hello world');
    const adapter = new GmailAdapter();

    const result = await adapter.insertText({
      element: editor,
      text: 'AI',
      source: 'selection',
      selection: { start: 6, end: 11 },
      frameId: 'frame-1',
    });

    expect(result.success).toBe(true);
    expect(readFieldText(editor)).toBe('Hello AI');
  });

  it('preserves line breaks for multi-line text', async () => {
    const editor = createGmailEditor('Hello');
    const adapter = new GmailAdapter();

    const result = await adapter.insertText({
      element: editor,
      text: '\nFirst line\nSecond line',
      source: 'caret',
      selection: null,
      frameId: 'frame-1',
    });

    expect(result.success).toBe(true);
    expect(readFieldText(editor)).toBe('Hello\nFirst line\nSecond line');
  });
});
