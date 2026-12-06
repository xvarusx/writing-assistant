// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WritingCorrectionEngine,
  type CorrectionTransport,
} from '../../src/content/correction-engine.ts';

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function createEngine(
  correctedText: string,
  personalDictionary: string[],
  options: { mode?: 'suggestion' | 'automatic' } = {},
): {
  engine: WritingCorrectionEngine;
  textarea: HTMLTextAreaElement;
  onSuggestionAvailable: ReturnType<typeof vi.fn>;
  requestCorrection: ReturnType<typeof vi.fn>;
} {
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);

  const requestCorrection = vi.fn<CorrectionTransport['requestCorrection']>().mockResolvedValue({
    originalText: textarea.value,
    correctedText,
    changed: true,
    model: 'qwen3:4b',
    requestId: 1,
  });
  const onSuggestionAvailable = vi.fn();

  const engine = new WritingCorrectionEngine({
    mode: options.mode ?? 'suggestion',
    debounceMs: 10,
    minTextLength: 5,
    personalDictionary,
    transport: {
      requestCorrection,
      cancelCorrection: vi.fn().mockResolvedValue(undefined),
    },
    onSuggestionAvailable,
  });
  engine.start();
  return { engine, textarea, onSuggestionAvailable, requestCorrection };
}

async function typeAndWait(textarea: HTMLTextAreaElement, text: string): Promise<void> {
  textarea.focus();
  textarea.value = text;
  textarea.setSelectionRange(text.length, text.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(10);
  await flushMicrotasks();
}

describe('personal dictionary correction protection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('discards a suggestion that rewrites a protected token', async () => {
    const { engine, textarea, onSuggestionAvailable } = createEngine(
      'Ousseman wrote the report.',
      ['Oussema'],
    );

    await typeAndWait(textarea, 'Oussema wrote teh report.');

    expect(onSuggestionAvailable).not.toHaveBeenCalled();
    expect(engine.getPendingSuggestion(textarea)).toBeNull();
    expect(textarea.value).toBe('Oussema wrote teh report.');
    engine.stop();
  });

  it('discards an automatic correction that drops a protected token', async () => {
    const { engine, textarea } = createEngine(
      'wrote the report.',
      ['Oussema'],
      { mode: 'automatic' },
    );

    await typeAndWait(textarea, 'Oussema wrote teh report.');

    expect(textarea.value).toBe('Oussema wrote teh report.');
    engine.stop();
  });

  it('allows a correction that preserves protected tokens while fixing another word', async () => {
    const { engine, textarea, onSuggestionAvailable } = createEngine(
      'Oussema wrote the report.',
      ['Oussema'],
    );

    await typeAndWait(textarea, 'Oussema wrote teh report.');

    expect(onSuggestionAvailable).toHaveBeenCalledTimes(1);
    expect(engine.getPendingSuggestion(textarea)?.correctedText).toBe(
      'Oussema wrote the report.',
    );
    engine.stop();
  });

  it('is case-insensitive for protection', async () => {
    const { engine, textarea, onSuggestionAvailable } = createEngine(
      'OUSSEMAN wrote the report.',
      ['Oussema'],
    );

    await typeAndWait(textarea, 'OUSSEMA wrote teh report.');

    expect(onSuggestionAvailable).not.toHaveBeenCalled();
    expect(textarea.value).toBe('OUSSEMA wrote teh report.');
    engine.stop();
  });

  it('does not protect a longer token that contains the entry', async () => {
    const { engine, textarea, onSuggestionAvailable } = createEngine(
      'Ousseman wrote the report.',
      ['Oussema'],
    );

    await typeAndWait(textarea, 'Ousseman wrote teh report.');

    expect(onSuggestionAvailable).toHaveBeenCalledTimes(1);
    engine.stop();
  });
});
