// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputObserver } from '../../src/content/input-observer.ts';

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('InputObserver', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('detects existing fields and tracks active field on focusin/focusout', () => {
    document.body.innerHTML = `
      <input id="first" type="text" />
      <textarea id="second"></textarea>
    `;

    const detected: string[] = [];
    const activeHistory: Array<string | null> = [];

    const observer = new InputObserver({
      onFieldDetected: (el) => detected.push(el.id),
      onActiveFieldChange: (el) => activeHistory.push(el?.id ?? null),
    });

    observer.start();
    expect(detected).toEqual(['first', 'second']);

    const first = document.getElementById('first') as HTMLInputElement;
    const second = document.getElementById('second') as HTMLTextAreaElement;

    first.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(observer.getActiveField()).toBe(first);

    first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: second }));
    second.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(observer.getActiveField()).toBe(second);
    expect(activeHistory).toEqual(['first', 'second']);

    observer.stop();
    expect(observer.getObservedFields()).toEqual([]);
    expect(observer.getActiveField()).toBeNull();
  });

  it('detects dynamically inserted fields and cleans up removed fields', async () => {
    const detected: string[] = [];
    const removed: string[] = [];

    const observer = new InputObserver({
      onFieldDetected: (el) => detected.push(el.id),
      onFieldRemoved: (el) => removed.push(el.id),
    });
    observer.start();

    const wrapper = document.createElement('div');
    const dynamicArea = document.createElement('textarea');
    dynamicArea.id = 'dyn-area';
    wrapper.appendChild(dynamicArea);
    document.body.appendChild(wrapper);

    await flushMicrotasks();
    expect(detected).toEqual(['dyn-area']);
    expect(observer.getObservedFields()).toHaveLength(1);

    wrapper.remove();
    await flushMicrotasks();
    expect(removed).toEqual(['dyn-area']);
    expect(observer.getObservedFields()).toHaveLength(0);

    observer.stop();
  });

  it('debounces rapid typing and fires once after the configured pause', () => {
    const area = document.createElement('textarea');
    document.body.appendChild(area);

    const onInputActivity = vi.fn();
    const onInputDebounced = vi.fn();

    const observer = new InputObserver({
      debounceMs: 1500,
      minTextLength: 20,
      onInputActivity,
      onInputDebounced,
    });
    observer.start();

    area.value = 'Hello, I am typing a ';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(1000);
    expect(onInputDebounced).not.toHaveBeenCalled();

    area.value = 'Hello, I am typing a longer sentence now.';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(1499);
    expect(onInputDebounced).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onInputActivity).toHaveBeenCalledTimes(2);
    expect(onInputDebounced).toHaveBeenCalledTimes(1);
    expect(onInputDebounced.mock.calls[0]?.[0]).toMatchObject({
      element: area,
      text: 'Hello, I am typing a longer sentence now.',
    });

    observer.stop();
  });

  it('enforces minimum text length including short search queries', () => {
    const search = document.createElement('input');
    search.type = 'search';
    document.body.appendChild(search);

    const onInputDebounced = vi.fn();
    const observer = new InputObserver({
      debounceMs: 1500,
      minTextLength: 20,
      onInputDebounced,
    });
    observer.start();

    search.value = 'short search';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(2000);
    expect(onInputDebounced).not.toHaveBeenCalled();

    search.value = 'this search query has enough characters';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(1500);
    expect(onInputDebounced).toHaveBeenCalledTimes(1);

    observer.stop();
  });

  it('never triggers debounced events for excluded or dynamically disabled fields', async () => {
    document.body.innerHTML = `
      <input id="pwd" type="password" value="very long secret password string" />
      <textarea id="ro" readonly>very long readonly text content here</textarea>
      <textarea id="mutable">This text is definitely long enough to trigger.</textarea>
    `;

    const onInputDebounced = vi.fn();
    const observer = new InputObserver({
      debounceMs: 500,
      minTextLength: 20,
      onInputDebounced,
    });
    observer.start();

    const pwd = document.getElementById('pwd') as HTMLInputElement;
    const ro = document.getElementById('ro') as HTMLTextAreaElement;
    const mutable = document.getElementById('mutable') as HTMLTextAreaElement;

    pwd.dispatchEvent(new Event('input', { bubbles: true }));
    ro.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(1000);
    expect(onInputDebounced).not.toHaveBeenCalled();

    // Start typing in an eligible field, then disable it before debounce fires.
    mutable.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(200);
    mutable.disabled = true;
    await flushMicrotasks();
    vi.advanceTimersByTime(500);
    expect(onInputDebounced).not.toHaveBeenCalled();

    observer.stop();
  });

  it('cancels pending timers when disabled via updateConfig or on excluded domain', () => {
    const area = document.createElement('textarea');
    document.body.appendChild(area);

    const onInputDebounced = vi.fn();
    const observer = new InputObserver({
      debounceMs: 500,
      minTextLength: 20,
      hostname: 'docs.example.com',
      onInputDebounced,
    });
    observer.start();

    area.value = 'This is a sufficiently long sentence for testing.';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(250);

    observer.updateConfig({ excludedDomains: ['example.com'] });
    vi.advanceTimersByTime(500);
    expect(onInputDebounced).not.toHaveBeenCalled();

    observer.stop();
  });
});
