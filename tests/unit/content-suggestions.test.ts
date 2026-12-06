// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { applySuggestionText } from '../../src/content/content.ts';

// Importing content.ts starts the content script once; in jsdom there is no
// chrome API, so it falls back to default settings and only installs listeners.
describe('applySuggestionText', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('replaces the whole field when the snapshot still matches', () => {
    const field = document.createElement('textarea');
    field.value = 'Hello world';
    document.body.appendChild(field);

    const applied = applySuggestionText(field, 'Bonjour le monde', 'Hello world');

    expect(applied).toBe(true);
    expect(field.value).toBe('Bonjour le monde');
  });

  it('replaces only the current selection when one exists', () => {
    const field = document.createElement('textarea');
    field.value = 'Hello world, this is a test';
    document.body.appendChild(field);
    field.focus();
    field.setSelectionRange(0, 11);

    const applied = applySuggestionText(field, 'Bonjour monde', 'Hello world, this is a test');

    expect(applied).toBe(true);
    expect(field.value).toBe('Bonjour monde, this is a test');
  });

  it('discards a stale suggestion when the field changed', () => {
    const field = document.createElement('textarea');
    field.value = 'Hello world, edited afterwards';
    document.body.appendChild(field);

    const applied = applySuggestionText(field, 'Bonjour le monde', 'Hello world');

    expect(applied).toBe(false);
    expect(field.value).toBe('Hello world, edited afterwards');
  });

  it('replaces a selection-based suggestion while the selection is unchanged', () => {
    const field = document.createElement('textarea');
    field.value = 'prefix Hello world suffix';
    document.body.appendChild(field);
    field.focus();
    field.setSelectionRange(7, 18);

    const applied = applySuggestionText(field, 'Bonjour le monde', 'Hello world');

    expect(applied).toBe(true);
    expect(field.value).toBe('prefix Bonjour le monde suffix');
  });
});
