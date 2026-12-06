// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { YahooAdapter } from '../../../src/content/insertion-adapters/yahoo-adapter.ts';
import { ProtonAdapter } from '../../../src/content/insertion-adapters/proton-adapter.ts';
import { ZohoAdapter } from '../../../src/content/insertion-adapters/zoho-adapter.ts';
import { readFieldText } from '../../../src/content/field-text.ts';

interface AdapterCase {
  name: string;
  platform: 'yahoo' | 'proton' | 'zoho';
  create: () => {
    adapter: YahooAdapter | ProtonAdapter | ZohoAdapter;
    editor: HTMLElement;
  };
}

const cases: AdapterCase[] = [
  {
    name: 'Yahoo Mail',
    platform: 'yahoo',
    create: () => {
      const editor = document.createElement('div');
      editor.setAttribute('contenteditable', 'true');
      editor.setAttribute('role', 'textbox');
      editor.setAttribute('data-test-id', 'compose-editor');
      editor.textContent = 'Hello';
      document.body.appendChild(editor);
      return { adapter: new YahooAdapter(), editor };
    },
  },
  {
    name: 'Proton Mail',
    platform: 'proton',
    create: () => {
      const editor = document.createElement('div');
      editor.className = 'composer-editor';
      editor.setAttribute('contenteditable', 'true');
      editor.textContent = 'Hello';
      document.body.appendChild(editor);
      return { adapter: new ProtonAdapter(), editor };
    },
  },
  {
    name: 'Zoho Mail',
    platform: 'zoho',
    create: () => {
      const editor = document.createElement('div');
      editor.id = 'editor';
      editor.setAttribute('contenteditable', 'true');
      editor.textContent = 'Hello';
      document.body.appendChild(editor);
      return { adapter: new ZohoAdapter(), editor };
    },
  },
];

describe.each(cases)('$name adapter', ({ platform, create }) => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('detects the compose editor', () => {
    const { adapter, editor } = create();
    expect(adapter.detectEditor(document)).toBe(editor);
    expect(adapter.platform.name).toBe(platform);
  });

  it('inserts at the caret using the platform method chain', async () => {
    const { adapter, editor } = create();

    const result = await adapter.insertText({
      element: editor,
      text: ' world',
      source: 'caret',
      selection: { start: 5, end: 5 },
      frameId: 'frame-1',
    });

    expect(result.success).toBe(true);
    expect(result.platform).toBe(platform);
    expect(readFieldText(editor)).toBe('Hello world');
  });
});

describe('custom editor model platforms', () => {
  it('start with DOM manipulation instead of execCommand', () => {
    expect(new ProtonAdapter().platform.insertionMethodPriority[0]).toBe('DOM_MANIPULATION');
    expect(new ZohoAdapter().platform.insertionMethodPriority[0]).toBe('DOM_MANIPULATION');
    expect(new YahooAdapter().platform.insertionMethodPriority[0]).toBe('EXEC_COMMAND');
  });
});
