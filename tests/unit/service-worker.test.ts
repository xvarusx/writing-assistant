import { describe, expect, it, vi } from 'vitest';
import { OllamaClient } from '../../src/background/ollama-client.ts';
import { createExtensionMessageProcessor } from '../../src/background/service-worker.ts';
import { DEFAULT_SETTINGS } from '../../src/shared/default.ts';
import { isExtensionMessage } from '../../src/shared/messages.ts';
import type {
  DeepPartial,
  ExtensionSettings,
  TransformationResult,
} from '../../src/shared/types.ts';

describe('isExtensionMessage', () => {
  it('validates supported message shapes', () => {
    expect(isExtensionMessage({ type: 'PING' })).toBe(true);
    expect(isExtensionMessage({ type: 'CHECK_CONNECTION' })).toBe(true);
    expect(
      isExtensionMessage({
        type: 'CORRECT_TEXT',
        requestId: 1,
        text: 'Hello world',
        language: 'en',
      }),
    ).toBe(true);
    expect(
      isExtensionMessage({
        type: 'TRANSFORM_TEXT',
        requestId: 2,
        text: 'Hey guys',
        action: 'make_formal',
      }),
    ).toBe(true);
    expect(isExtensionMessage({ type: 'CANCEL_REQUEST', requestId: 1 })).toBe(true);
    expect(isExtensionMessage({ type: 'ABORT_REQUEST', requestId: 1 })).toBe(true);
    expect(isExtensionMessage({ type: 'GET_SETTINGS' })).toBe(true);
    expect(isExtensionMessage({ type: 'UPDATE_SETTINGS', settings: { enabled: false } })).toBe(
      true,
    );
  });

  it('rejects malformed messages', () => {
    expect(isExtensionMessage(null)).toBe(false);
    expect(isExtensionMessage({})).toBe(false);
    expect(isExtensionMessage({ type: 'UNKNOWN' })).toBe(false);
    expect(isExtensionMessage({ type: 'CORRECT_TEXT', requestId: '', text: 'Hello' })).toBe(false);
    expect(
      isExtensionMessage({
        type: 'CORRECT_TEXT',
        requestId: 1,
        text: 'Hello',
        language: 'de',
      }),
    ).toBe(false);
  });
});

describe('createExtensionMessageProcessor', () => {
  it('handles PING and rejects invalid messages', async () => {
    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config),
    });

    expect(await processor.processMessage({ type: 'PING' }, undefined)).toEqual({
      ok: true,
      data: { alive: true },
    });

    const invalid = await processor.processMessage({ type: 'BOGUS' }, undefined);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.error.code).toBe('INVALID_MESSAGE');
    }
  });

  it('opens the email composer popup without navigating the page away', async () => {
    const openComposerPopup = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config),
      openComposerPopup,
    });

    const response = await processor.processMessage({ type: 'OPEN_EMAIL_COMPOSER' }, undefined);

    expect(response).toEqual({ ok: true, data: { opened: true } });
    expect(openComposerPopup).toHaveBeenCalledTimes(1);
  });

  it('routes CORRECT_TEXT and supports CANCEL_REQUEST for active requests', async () => {
    let resolveFetch: ((res: Response) => void) | undefined;
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      return new Promise<Response>((resolve, reject) => {
        resolveFetch = resolve;
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config, fetchMock),
    });

    const correctionPromise = processor.processMessage(
      {
        type: 'CORRECT_TEXT',
        requestId: 42,
        text: 'Bonjour je suis tres content.',
        language: 'fr',
      },
      undefined,
    );

    // Wait a microtask so getSettings() resolves and fetchMock is invoked.
    await Promise.resolve();
    await Promise.resolve();
    expect(processor.getActiveRequestCount()).toBe(1);

    const cancelResponse = await processor.processMessage(
      { type: 'CANCEL_REQUEST', requestId: 42 },
      undefined,
    );
    expect(cancelResponse).toEqual({ ok: true, data: { cancelled: true } });

    const correctionResponse = await correctionPromise;
    expect(correctionResponse.ok).toBe(false);
    if (!correctionResponse.ok) {
      expect(correctionResponse.error.code).toBe('ABORTED');
    }
    expect(processor.getActiveRequestCount()).toBe(0);
    expect(resolveFetch).toBeDefined();
  });

  it('runs TRANSLATE_TEXT and IMPROVE_TEXT in parallel with one requestId without aborting each other', async () => {
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      const body = typeof init?.body === 'string' ? init.body : '';
      const isTranslation = body.includes('translatedText');
      const content = isTranslation
        ? JSON.stringify({ translatedText: 'Bonjour le monde' })
        : JSON.stringify({ improvedText: 'Hello, world!' });
      return new Promise<Response>((resolve) => {
        setTimeout(() => {
          resolve(
            new Response(JSON.stringify({ model: 'qwen3:4b', message: { content } }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }, 5);
      });
    });

    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config, fetchMock),
    });

    const [translation, improvement] = await Promise.all([
      processor.processMessage(
        {
          type: 'TRANSLATE_TEXT',
          requestId: 99,
          text: 'Hello world',
          sourceLanguage: 'en',
          targetLanguage: 'fr',
        },
        undefined,
      ),
      processor.processMessage(
        { type: 'IMPROVE_TEXT', requestId: 99, text: 'Hello world', language: 'en' },
        undefined,
      ),
    ]);

    expect(translation.ok).toBe(true);
    expect(improvement.ok).toBe(true);
    if (translation.ok) {
      expect((translation.data as { translatedText: string }).translatedText).toBe(
        'Bonjour le monde',
      );
    }
    if (improvement.ok) {
      expect((improvement.data as { improvedText: string }).improvedText).toBe('Hello, world!');
    }
  });

  it('routes TRANSFORM_TEXT and returns transformed result', async () => {
    const fetchMock = vi.fn<typeof fetch>((_url, _init) => {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            model: 'qwen3:4b',
            message: {
              content: JSON.stringify({
                transformedText: 'Dear colleagues, please review.',
                summary: 'Formal rewrite',
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config, fetchMock),
    });

    const response = await processor.processMessage(
      {
        type: 'TRANSFORM_TEXT',
        requestId: 7,
        text: 'hey check this out guys',
        action: 'make_formal',
      },
      undefined,
    );

    expect(response.ok).toBe(true);
    if (response.ok) {
      const result = response.data as TransformationResult;
      expect(result.transformedText).toBe('Dear colleagues, please review.');
      expect(result.action).toBe('make_formal');
    }
  });

  it('handles GET_SETTINGS and UPDATE_SETTINGS via the injected persistence hook', async () => {
    let stored = DEFAULT_SETTINGS;
    const saveSettings = vi.fn((patch: DeepPartial<ExtensionSettings>) => {
      stored = { ...stored, ...patch } as ExtensionSettings;
      return Promise.resolve(stored);
    });
    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(stored),
      createClient: (config) => new OllamaClient(config),
      saveSettings,
    });

    const fetched = await processor.processMessage({ type: 'GET_SETTINGS' }, undefined);
    expect(fetched).toEqual({ ok: true, data: DEFAULT_SETTINGS });

    const updated = await processor.processMessage(
      { type: 'UPDATE_SETTINGS', settings: { debounceMs: 750 } },
      undefined,
    );
    expect(updated.ok).toBe(true);
    expect(saveSettings).toHaveBeenCalledTimes(1);
    expect(stored.debounceMs).toBe(750);
  });

  it('returns the real write failure in the response envelope', async () => {
    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config),
      saveSettings: () => Promise.reject(new Error('QUOTA_BYTES quota exceeded')),
    });

    const response = await processor.processMessage(
      { type: 'UPDATE_SETTINGS', settings: { debounceMs: 750 } },
      undefined,
    );

    expect(response).toEqual({
      ok: false,
      error: {
        code: 'HTTP_ERROR',
        message: 'QUOTA_BYTES quota exceeded',
        retryable: false,
      },
    });
  });

  it('routes wrapper updates through the persistence hook with the patched group', async () => {
    const saveSettings = vi.fn((patch: DeepPartial<ExtensionSettings>) =>
      Promise.resolve({ ...DEFAULT_SETTINGS, ...patch } as ExtensionSettings),
    );
    const processor = createExtensionMessageProcessor({
      getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      createClient: (config) => new OllamaClient(config),
      saveSettings,
    });

    const translation = await processor.processMessage(
      { type: 'UPDATE_TRANSLATION_SETTINGS', settings: { targetLanguage: 'de' } },
      undefined,
    );
    expect(translation.ok).toBe(true);
    expect(saveSettings).toHaveBeenLastCalledWith({
      translationSettings: { targetLanguage: 'de' },
    });

    const correction = await processor.processMessage(
      { type: 'UPDATE_AUTO_CORRECTION_SETTINGS', settings: { enabled: true } },
      undefined,
    );
    expect(correction.ok).toBe(true);
    expect(saveSettings).toHaveBeenLastCalledWith({
      autoCorrectionSettings: { enabled: true },
    });
  });
});
