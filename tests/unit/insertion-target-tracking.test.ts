// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { InputObserver } from '../../src/content/input-observer.ts';

describe('InputObserver insertion target tracking', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('remembers the focused editor and its caret after focus leaves', () => {
    const field = document.createElement('textarea');
    field.value = 'Hello world';
    document.body.appendChild(field);

    const observer = new InputObserver({ trackInsertionTarget: true });
    observer.start();

    field.focus();
    field.setSelectionRange(5, 5);
    document.dispatchEvent(new Event('selectionchange'));

    const target = observer.getInsertionTarget();
    expect(target?.element).toBe(field);
    expect(target?.selection).toEqual({ start: 5, end: 5 });

    field.blur();
    expect(observer.getInsertionTarget()?.element).toBe(field);

    observer.stop();
  });

  it('tracks insertion-only editors that suggestions exclude', () => {
    const editor = document.createElement('div');
    editor.className = 'ms-rtestate-write';
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'Draft';
    document.body.appendChild(editor);

    const observer = new InputObserver({ trackInsertionTarget: true });
    observer.start();

    editor.focus();
    expect(observer.getInsertionTarget()?.element).toBe(editor);

    observer.stop();
  });

  it('clears the target when the editor is removed', async () => {
    const field = document.createElement('textarea');
    field.value = 'Hello';
    document.body.appendChild(field);

    const observer = new InputObserver({ trackInsertionTarget: true });
    observer.start();
    field.focus();
    expect(observer.getInsertionTarget()).not.toBeNull();

    field.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(observer.getInsertionTarget()).toBeNull();

    observer.stop();
  });
});
