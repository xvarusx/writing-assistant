// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { OutlookAdapter } from '../../../src/content/insertion-adapters/outlook-adapter.ts';
import { readFieldText } from '../../../src/content/field-text.ts';

function createOutlookEditor(text: string, wrapperAttribute = 'data-outlook-editor'): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.setAttribute(wrapperAttribute, '');
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('role', 'textbox');
  editor.textContent = text;
  wrapper.appendChild(editor);
  document.body.appendChild(wrapper);
  return editor;
}

describe('OutlookAdapter', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('detects the editor through Outlook DOM markers', () => {
    const editor = createOutlookEditor('Draft');
    const adapter = new OutlookAdapter();

    expect(adapter.detectEditor(document)).toBe(editor);
    expect(adapter.platform.name).toBe('outlook');
  });

  it('detects the legacy ms-rtestate-write editor', () => {
    const editor = document.createElement('div');
    editor.className = 'ms-rtestate-write';
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'Legacy';
    document.body.appendChild(editor);

    expect(new OutlookAdapter().detectEditor(document)).toBe(editor);
  });

  it('inserts at the caret inside the iframe-local editor', async () => {
    const editor = createOutlookEditor('Dear team');
    const adapter = new OutlookAdapter();

    const result = await adapter.insertText({
      element: editor,
      text: ', hello',
      source: 'caret',
      selection: { start: 9, end: 9 },
      frameId: 'outlook-frame',
    });

    expect(result.success).toBe(true);
    expect(result.platform).toBe('outlook');
    expect(readFieldText(editor)).toBe('Dear team, hello');
  });

  it('replaces a selection', async () => {
    const editor = createOutlookEditor('Hello world');
    const adapter = new OutlookAdapter();

    const result = await adapter.insertText({
      element: editor,
      text: 'team',
      source: 'selection',
      selection: { start: 6, end: 11 },
      frameId: 'outlook-frame',
    });

    expect(result.success).toBe(true);
    expect(readFieldText(editor)).toBe('Hello team');
  });
});
