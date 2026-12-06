import { describe, expect, it, vi } from 'vitest';
import type { OllamaClient } from '../../src/background/ollama-client.ts';
import { createExtensionMessageProcessor } from '../../src/background/service-worker.ts';
import { DEFAULT_SETTINGS } from '../../src/shared/default.ts';
import { mergeExtensionSettings } from '../../src/shared/storage.ts';

describe('performance settings sanitization', () => {
  it('clamps each value independently to its range', () => {
    const settings = mergeExtensionSettings({
      debounceMs: -50,
      minTextLength: 0,
      numCtx: 100_000,
      temperature: 9,
      requestTimeoutMs: 10,
    });

    expect(settings.debounceMs).toBe(0);
    expect(settings.minTextLength).toBe(1);
    expect(settings.numCtx).toBe(8_192);
    expect(settings.temperature).toBe(2);
    expect(settings.requestTimeoutMs).toBe(1_000);
  });

  it('clamps above the maximum and rounds whole-number fields', () => {
    const settings = mergeExtensionSettings({
      debounceMs: 20_000,
      minTextLength: 900,
      numCtx: 9_000.4,
      temperature: 1.27,
      requestTimeoutMs: 500_000.9,
    });

    expect(settings.debounceMs).toBe(10_000);
    expect(settings.minTextLength).toBe(500);
    expect(settings.numCtx).toBe(8_192);
    expect(settings.temperature).toBe(1.3);
    expect(settings.requestTimeoutMs).toBe(120_000);
  });

  it('accepts in-range values and rounds them', () => {
    const settings = mergeExtensionSettings({
      debounceMs: 1499.6,
      minTextLength: 20.4,
      numCtx: 4096.7,
      temperature: 0.14,
      requestTimeoutMs: 30_000.2,
    });

    expect(settings.debounceMs).toBe(1_500);
    expect(settings.minTextLength).toBe(20);
    expect(settings.numCtx).toBe(4_097);
    expect(settings.temperature).toBe(0.1);
    expect(settings.requestTimeoutMs).toBe(30_000);
  });

  it('falls back per field for non-finite and non-numeric values without resetting others', () => {
    const settings = mergeExtensionSettings({
      debounceMs: 'not-a-number',
      minTextLength: Number.NaN,
      numCtx: Number.POSITIVE_INFINITY,
      temperature: undefined,
      requestTimeoutMs: null,
      enabled: false,
    });

    expect(settings.debounceMs).toBe(DEFAULT_SETTINGS.debounceMs);
    expect(settings.minTextLength).toBe(DEFAULT_SETTINGS.minTextLength);
    expect(settings.numCtx).toBe(DEFAULT_SETTINGS.numCtx);
    expect(settings.temperature).toBe(DEFAULT_SETTINGS.temperature);
    expect(settings.requestTimeoutMs).toBe(DEFAULT_SETTINGS.requestTimeoutMs);
    expect(settings.enabled).toBe(false);
  });

  it('accepts numeric strings', () => {
    const settings = mergeExtensionSettings({
      debounceMs: '1200',
      minTextLength: '30',
      numCtx: '2048',
      temperature: '0.7',
      requestTimeoutMs: '45000',
    });

    expect(settings.debounceMs).toBe(1_200);
    expect(settings.minTextLength).toBe(30);
    expect(settings.numCtx).toBe(2_048);
    expect(settings.temperature).toBe(0.7);
    expect(settings.requestTimeoutMs).toBe(45_000);
  });
});

describe('performance settings application', () => {
  it('passes the saved inference parameters to the provider client', async () => {
    const configs: Array<{ numCtx?: number; temperature?: number; timeoutMs?: number }> = [];
    const client = {
      correctText: vi.fn().mockResolvedValue({
        originalText: 'Hello world.',
        correctedText: 'Hello world.',
        changed: false,
        model: 'qwen3:4b',
      }),
    };
    const processor = createExtensionMessageProcessor({
      getSettings: () =>
        Promise.resolve(
          mergeExtensionSettings({
            ...DEFAULT_SETTINGS,
            numCtx: 2_048,
            temperature: 0.7,
            requestTimeoutMs: 45_000,
          }),
        ),
      createClient: (config) => {
        configs.push(config);
        return client as unknown as OllamaClient;
      },
    });

    await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 1, text: 'Hello world.', language: 'en' },
      undefined,
    );

    expect(configs).toHaveLength(1);
    expect(configs[0]).toMatchObject({
      numCtx: 2_048,
      temperature: 0.7,
      timeoutMs: 45_000,
    });
  });
});
