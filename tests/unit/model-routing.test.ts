import { describe, expect, it, vi } from 'vitest';
import type { OllamaClient } from '../../src/background/ollama-client.ts';
import { createExtensionMessageProcessor } from '../../src/background/service-worker.ts';
import { DEFAULT_SETTINGS } from '../../src/shared/default.ts';
import type { ExtensionSettings } from '../../src/shared/types.ts';

function createRecordingClient() {
  const models: string[] = [];
  const client = {
    checkConnection: vi.fn().mockResolvedValue({ connected: true }),
    correctText: vi.fn((input: { requestId: number; text: string }) => ({
      originalText: input.text,
      correctedText: input.text,
      changed: false,
      model: 'recorded',
      requestId: input.requestId,
    })),
    translateText: vi.fn(
      (input: {
        requestId: number;
        text: string;
        sourceLanguage: 'en' | 'fr';
        targetLanguage: 'en' | 'fr';
      }) => ({
        requestId: input.requestId,
        originalText: input.text,
        translatedText: input.text,
        sourceLanguage: input.sourceLanguage,
        targetLanguage: input.targetLanguage,
        model: 'recorded',
      }),
    ),
    improveText: vi.fn((input: { requestId: number; text: string; language: 'en' | 'fr' }) => ({
      requestId: input.requestId,
      originalText: input.text,
      improvedText: input.text,
      language: input.language,
      model: 'recorded',
    })),
    transformText: vi.fn(
      (input: { requestId: number; text: string; action: 'make_formal' }) => ({
        requestId: input.requestId,
        originalText: input.text,
        transformedText: input.text,
        action: input.action,
        model: 'recorded',
      }),
    ),
    generateEmailDraft: vi.fn((input: { requestId: number }) => ({
      requestId: input.requestId,
      subject: 'Subject',
      body: 'Body',
    })),
  };

  return {
    models,
    client,
    createClient: (config: { model?: string }) => {
      models.push(config.model ?? '');
      return client as unknown as OllamaClient;
    },
  };
}

function settings(overrides: Partial<ExtensionSettings>): ExtensionSettings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

describe('independent model routing', () => {
  it('uses the translation model for translation', async () => {
    const recorded = createRecordingClient();
    const processor = createExtensionMessageProcessor({
      getSettings: () =>
        Promise.resolve(settings({ model: 'correction:1b', translationModel: 'translation:2b' })),
      createClient: recorded.createClient,
    });

    const response = await processor.processMessage(
      {
        type: 'TRANSLATE_TEXT',
        requestId: 1,
        text: 'Bonjour le monde',
        sourceLanguage: 'fr',
        targetLanguage: 'en',
      },
      undefined,
    );

    expect(response.ok).toBe(true);
    expect(recorded.models).toEqual(['translation:2b']);
    expect(recorded.client.translateText).toHaveBeenCalledTimes(1);
  });

  it('uses the correction model for correction, transformation and improvement', async () => {
    const recorded = createRecordingClient();
    const processor = createExtensionMessageProcessor({
      getSettings: () =>
        Promise.resolve(settings({ model: 'correction:1b', translationModel: 'translation:2b' })),
      createClient: recorded.createClient,
    });

    await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 1, text: 'Hello world.', language: 'en' },
      undefined,
    );
    await processor.processMessage(
      { type: 'TRANSFORM_TEXT', requestId: 2, text: 'Hello world.', action: 'make_formal' },
      undefined,
    );
    await processor.processMessage(
      { type: 'IMPROVE_TEXT', requestId: 3, text: 'Hello world.', language: 'en' },
      undefined,
    );
    await processor.processMessage(
      { type: 'GENERATE_EMAIL', requestId: 4, notes: 'Hello', tone: 'professional' },
      undefined,
    );

    expect(recorded.models).toEqual([
      'correction:1b',
      'correction:1b',
      'correction:1b',
      'correction:1b',
    ]);
  });

  it('lets an explicit message override win over the setting', async () => {
    const recorded = createRecordingClient();
    const processor = createExtensionMessageProcessor({
      getSettings: () =>
        Promise.resolve(settings({ model: 'correction:1b', translationModel: 'translation:2b' })),
      createClient: recorded.createClient,
    });

    await processor.processMessage(
      {
        type: 'TRANSLATE_TEXT',
        requestId: 1,
        text: 'Bonjour',
        sourceLanguage: 'fr',
        targetLanguage: 'en',
        model: 'override:3b',
      },
      undefined,
    );
    await processor.processMessage(
      {
        type: 'CORRECT_TEXT',
        requestId: 2,
        text: 'Hello world.',
        language: 'en',
        model: 'override:4b',
      },
      undefined,
    );

    expect(recorded.models).toEqual(['override:3b', 'override:4b']);
  });

  it('allows both settings to contain the same model', async () => {
    const recorded = createRecordingClient();
    const processor = createExtensionMessageProcessor({
      getSettings: () =>
        Promise.resolve(settings({ model: 'same:1b', translationModel: 'same:1b' })),
      createClient: recorded.createClient,
    });

    await processor.processMessage(
      {
        type: 'TRANSLATE_TEXT',
        requestId: 1,
        text: 'Bonjour',
        sourceLanguage: 'fr',
        targetLanguage: 'en',
      },
      undefined,
    );
    await processor.processMessage(
      { type: 'CORRECT_TEXT', requestId: 2, text: 'Hello world.', language: 'en' },
      undefined,
    );

    expect(recorded.models).toEqual(['same:1b', 'same:1b']);
  });
});
