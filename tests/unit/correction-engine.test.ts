// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WritingCorrectionEngine,
  type CorrectionTransport,
} from '../../src/content/correction-engine.ts';
import type { CorrectionResult } from '../../src/shared/types.ts';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('WritingCorrectionEngine', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('works in suggestion mode by default without modifying the field until accepted', async () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const requestCorrection = vi.fn<CorrectionTransport['requestCorrection']>().mockResolvedValue({
      originalText: 'I am very intersted in this job.',
      correctedText: 'I am very interested in this job.',
      changed: true,
      model: 'qwen3:4b',
      requestId: 1,
    });
    const cancelCorrection = vi
      .fn<CorrectionTransport['cancelCorrection']>()
      .mockResolvedValue(undefined);

    const onSuggestionAvailable = vi.fn();
    const onCorrectionApplied = vi.fn();

    const engine = new WritingCorrectionEngine({
      mode: 'suggestion',
      debounceMs: 1500,
      minTextLength: 20,
      transport: { requestCorrection, cancelCorrection },
      onSuggestionAvailable,
      onCorrectionApplied,
    });
    engine.start();

    textarea.focus();
    textarea.value = 'I am very intersted in this job.';
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));

    vi.advanceTimersByTime(1500);
    await flushMicrotasks();

    expect(requestCorrection).toHaveBeenCalledTimes(1);
    // Original field must not be modified in suggestion mode.
    expect(textarea.value).toBe('I am very intersted in this job.');
    expect(onSuggestionAvailable).toHaveBeenCalledTimes(1);
    expect(engine.getPendingSuggestion(textarea)?.correctedText).toBe(
      'I am very interested in this job.',
    );

    // Accepting applies correction, preserves cursor at end, and enables undo.
    expect(engine.acceptSuggestion(textarea)).toBe(true);
    expect(textarea.value).toBe('I am very interested in this job.');
    expect(textarea.selectionStart).toBe(textarea.value.length);
    expect(engine.canUndo(textarea)).toBe(true);
    expect(onCorrectionApplied).toHaveBeenCalledTimes(1);

    // Applying must not schedule an infinite re-correction loop.
    vi.advanceTimersByTime(5000);
    await flushMicrotasks();
    expect(requestCorrection).toHaveBeenCalledTimes(1);

    // Undo restores original text and does not trigger another request.
    expect(engine.undoLastCorrection(textarea)).toBe(true);
    expect(textarea.value).toBe('I am very intersted in this job.');
    vi.advanceTimersByTime(5000);
    await flushMicrotasks();
    expect(requestCorrection).toHaveBeenCalledTimes(1);

    engine.stop();
  });

  it('supports automatic correction mode, cursor preservation, and undo', async () => {
    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);

    const requestCorrection = vi.fn<CorrectionTransport['requestCorrection']>().mockResolvedValue({
      originalText: 'Bonjour je suis tres interesse aujourd hui',
      correctedText: 'Bonjour, je suis très intéressé aujourd hui',
      changed: true,
      model: 'qwen3:4b',
    });

    const onCorrectionApplied = vi.fn();
    const engine = new WritingCorrectionEngine({
      mode: 'automatic',
      debounceMs: 1000,
      minTextLength: 20,
      transport: {
        requestCorrection,
        cancelCorrection: vi.fn().mockResolvedValue(undefined),
      },
      onCorrectionApplied,
    });
    engine.start();

    input.focus();
    input.value = 'Bonjour je suis tres interesse aujourd hui';
    // Caret right after "interesse" (index 30)
    input.setSelectionRange(30, 30);
    input.dispatchEvent(new Event('input', { bubbles: true }));

    vi.advanceTimersByTime(1000);
    await flushMicrotasks();

    expect(input.value).toBe('Bonjour, je suis très intéressé aujourd hui');
    // Caret shifts by +1 from inserted comma while staying right after "intéressé".
    expect(input.selectionStart).toBe(31);
    expect(onCorrectionApplied).toHaveBeenCalledTimes(1);
    expect(engine.canUndo(input)).toBe(true);

    // Undo restores original text and original caret index 30.
    expect(engine.undoLastCorrection(input)).toBe(true);
    expect(input.value).toBe('Bonjour je suis tres interesse aujourd hui');
    expect(input.selectionStart).toBe(30);

    engine.stop();
  });

  it('prevents race conditions: newer user input is never overwritten by slow AI responses', async () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const firstDeferred = createDeferred<CorrectionResult>();
    const secondDeferred = createDeferred<CorrectionResult>();

    const requestCorrection = vi
      .fn<CorrectionTransport['requestCorrection']>()
      .mockReturnValueOnce(firstDeferred.promise)
      .mockReturnValueOnce(secondDeferred.promise);
    const cancelCorrection = vi
      .fn<CorrectionTransport['cancelCorrection']>()
      .mockResolvedValue(undefined);

    const engine = new WritingCorrectionEngine({
      mode: 'automatic',
      debounceMs: 500,
      minTextLength: 20,
      transport: { requestCorrection, cancelCorrection },
    });
    engine.start();

    // User types initial sentence and pauses -> request 1 starts.
    textarea.value = 'Bonjour je suis tres interesse';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(500);
    await flushMicrotasks();

    expect(requestCorrection).toHaveBeenCalledTimes(1);
    const firstRequestId = requestCorrection.mock.calls[0]?.[0].requestId;
    expect(firstRequestId).toBeDefined();

    // User continues typing before response 1 arrives.
    textarea.value = 'Bonjour je suis tres interesse par ce poste.';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));

    expect(cancelCorrection).toHaveBeenCalledWith(firstRequestId);

    // Old response 1 resolves late: must be ignored and never overwrite newer input!
    firstDeferred.resolve({
      originalText: 'Bonjour je suis tres interesse',
      correctedText: 'Bonjour, je suis très intéressé.',
      changed: true,
      model: 'qwen3:4b',
    });
    await flushMicrotasks();

    expect(textarea.value).toBe('Bonjour je suis tres interesse par ce poste.');

    // User pauses again -> request 2 runs and applies cleanly.
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(requestCorrection).toHaveBeenCalledTimes(2);

    secondDeferred.resolve({
      originalText: 'Bonjour je suis tres interesse par ce poste.',
      correctedText: 'Bonjour, je suis très intéressé par ce poste.',
      changed: true,
      model: 'qwen3:4b',
    });
    await flushMicrotasks();

    expect(textarea.value).toBe('Bonjour, je suis très intéressé par ce poste.');
    engine.stop();
  });

  it('rejects outdated response via snapshot check even without an intervening input event', async () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const deferred = createDeferred<CorrectionResult>();
    const engine = new WritingCorrectionEngine({
      mode: 'automatic',
      debounceMs: 300,
      minTextLength: 20,
      transport: {
        requestCorrection: vi.fn().mockReturnValue(deferred.promise),
        cancelCorrection: vi.fn().mockResolvedValue(undefined),
      },
    });
    engine.start();
    engine.observe(textarea);

    textarea.value = 'Original text that is long enough.';
    engine.scheduleCorrection(textarea);

    // Mutate value directly without dispatching input event.
    textarea.value = 'Original text that is long enough and edited directly.';

    deferred.resolve({
      originalText: 'Original text that is long enough.',
      correctedText: 'Corrected stale text.',
      changed: true,
      model: 'qwen3:4b',
    });
    await flushMicrotasks();

    expect(textarea.value).toBe('Original text that is long enough and edited directly.');
    engine.stop();
  });

  it('does not generate duplicate requests for unchanged or rejected text', async () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const requestCorrection = vi
      .fn<CorrectionTransport['requestCorrection']>()
      .mockResolvedValueOnce({
        originalText: 'This sentence is already completely fine.',
        correctedText: 'This sentence is already completely fine.',
        changed: false,
        model: 'qwen3:4b',
      })
      .mockResolvedValueOnce({
        originalText: 'This sentence has one small typo.',
        correctedText: 'This sentence has one small typoo.',
        changed: true,
        model: 'qwen3:4b',
      });

    const engine = new WritingCorrectionEngine({
      mode: 'suggestion',
      debounceMs: 200,
      minTextLength: 20,
      transport: {
        requestCorrection,
        cancelCorrection: vi.fn().mockResolvedValue(undefined),
      },
    });
    engine.start();
    engine.observe(textarea);

    textarea.value = 'This sentence is already completely fine.';
    engine.scheduleCorrection(textarea);
    await flushMicrotasks();

    // Calling scheduleCorrection again on unchanged text must not make a second AI call.
    engine.scheduleCorrection(textarea);
    await flushMicrotasks();
    expect(requestCorrection).toHaveBeenCalledTimes(1);

    // Rejecting a suggestion prevents re-requesting for the same text.
    textarea.value = 'This sentence has one small typo.';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(200);
    await flushMicrotasks();
    expect(requestCorrection).toHaveBeenCalledTimes(2);
    expect(engine.rejectSuggestion(textarea)).toBe(true);

    engine.scheduleCorrection(textarea);
    await flushMicrotasks();
    expect(requestCorrection).toHaveBeenCalledTimes(2);

    engine.stop();
  });

  it('surfaces non-abort errors via onStatusChange without modifying field text', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'Text that triggers a failing Ollama call.';
    document.body.appendChild(textarea);

    const onStatusChange = vi.fn();
    const engine = new WritingCorrectionEngine({
      mode: 'automatic',
      minTextLength: 20,
      transport: {
        requestCorrection: vi.fn().mockRejectedValue(new Error('Ollama offline')),
        cancelCorrection: vi.fn().mockResolvedValue(undefined),
      },
      onStatusChange,
    });
    engine.start();
    engine.observe(textarea);

    engine.scheduleCorrection(textarea);
    await flushMicrotasks();

    expect(textarea.value).toBe('Text that triggers a failing Ollama call.');
    expect(onStatusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        element: textarea,
        status: 'error',
      }),
    );

    engine.stop();
  });
});
