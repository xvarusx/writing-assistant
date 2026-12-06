import { describe, expect, it, vi } from 'vitest';
import type { OllamaClient } from '../../src/background/ollama-client.ts';
import { createExtensionMessageProcessor } from '../../src/background/service-worker.ts';
import { DEFAULT_SETTINGS } from '../../src/shared/default.ts';
import type { ExtensionSettings } from '../../src/shared/types.ts';

function createProcessor(excludedDomains: string[]) {
  const client = {
    correctText: vi.fn().mockResolvedValue({
      originalText: 'text',
      correctedText: 'text',
      changed: false,
      model: 'qwen3:4b',
    }),
    translateText: vi.fn().mockResolvedValue({
      requestId: 1,
      originalText: 'text',
      translatedText: 'text',
      sourceLanguage: 'fr',
      targetLanguage: 'en',
      model: 'translategemma:4b',
    }),
    improveText: vi.fn().mockResolvedValue({
      requestId: 1,
      originalText: 'text',
      improvedText: 'text',
      language: 'en',
      model: 'qwen3:4b',
    }),
    transformText: vi.fn().mockResolvedValue({
      requestId: 1,
      originalText: 'text',
      transformedText: 'text',
      action: 'make_formal',
      model: 'qwen3:4b',
    }),
    generateEmailDraft: vi.fn().mockResolvedValue({
      requestId: 1,
      subject: 'Subject',
      body: 'Body',
    }),
  };

  const settings: ExtensionSettings = { ...DEFAULT_SETTINGS, excludedDomains };
  const processor = createExtensionMessageProcessor({
    getSettings: () => Promise.resolve(settings),
    createClient: () => client as unknown as OllamaClient,
  });
  return { processor, client };
}

describe('background domain exclusion gate', () => {
  const excludedSender = { url: 'https://mail.example.com/inbox' };

  it('rejects correction, translation, improvement, rewrite and email for excluded senders', async () => {
    const { processor, client } = createProcessor(['example.com']);

    const correction = await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 1, text: 'Hello world.', language: 'en' },
      excludedSender,
    );
    const translation = await processor.processMessage(
      {
        type: 'TRANSLATE_TEXT',
        requestId: 2,
        text: 'Bonjour',
        sourceLanguage: 'fr',
        targetLanguage: 'en',
      },
      excludedSender,
    );
    const improvement = await processor.processMessage(
      { type: 'IMPROVE_TEXT', requestId: 3, text: 'Hello world.', language: 'en' },
      excludedSender,
    );
    const transform = await processor.processMessage(
      { type: 'TRANSFORM_TEXT', requestId: 4, text: 'Hello world.', action: 'make_formal' },
      excludedSender,
    );
    const email = await processor.processMessage(
      { type: 'GENERATE_EMAIL', requestId: 5, notes: 'Hello', tone: 'professional' },
      excludedSender,
    );

    for (const response of [correction, translation, improvement, transform, email]) {
      expect(response.ok).toBe(false);
      if (!response.ok) {
        expect(response.error.code).toBe('DOMAIN_EXCLUDED');
        expect(response.error.retryable).toBe(false);
      }
    }

    expect(client.correctText).not.toHaveBeenCalled();
    expect(client.translateText).not.toHaveBeenCalled();
    expect(client.improveText).not.toHaveBeenCalled();
    expect(client.transformText).not.toHaveBeenCalled();
    expect(client.generateEmailDraft).not.toHaveBeenCalled();
  });

  it('allows non-excluded senders and lookalike hostnames', async () => {
    const { processor, client } = createProcessor(['example.com']);

    const response = await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 1, text: 'Hello world.', language: 'en' },
      { url: 'https://notexample.com/page' },
    );

    expect(response.ok).toBe(true);
    expect(client.correctText).toHaveBeenCalledTimes(1);
  });

  it('does not block extension-origin requests that carry no page hostname', async () => {
    const { processor, client } = createProcessor(['example.com']);

    const response = await processor.processMessage(
      { type: 'GENERATE_EMAIL', requestId: 1, notes: 'Hello', tone: 'professional' },
      { url: 'chrome-extension://abcdefghijklmnopqrstuvwxyz/popup.html' },
    );

    expect(response.ok).toBe(true);
    expect(client.generateEmailDraft).toHaveBeenCalledTimes(1);
  });

  it('still enforces exclusion after settings are read again', async () => {
    const { processor, client } = createProcessor(['example.com']);
    const first = await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 1, text: 'Hello world.', language: 'en' },
      excludedSender,
    );
    const second = await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 2, text: 'Hello world.', language: 'en' },
      excludedSender,
    );

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    expect(client.correctText).not.toHaveBeenCalled();
  });
});
