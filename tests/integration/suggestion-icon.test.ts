import { describe, expect, it } from 'vitest';
import { createExtensionMessageProcessor } from '../../src/background/service-worker.ts';
import { OllamaClient } from '../../src/background/ollama-client.ts';
import { detectLanguage } from '../../src/content/language-detector.ts';
import {
  DEFAULT_MODEL,
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_SETTINGS,
} from '../../src/shared/default.ts';

/**
 * Full suggestion flow through the same path the content script uses:
 * local language detection -> service-worker message -> Ollama -> response.
 * Requires a live local Ollama with the default model (see `pnpm test:live`).
 */
describe('suggestion icon flow (live Ollama)', () => {
  const processor = createExtensionMessageProcessor({
    getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
    createClient: (config) =>
      new OllamaClient({
        ...config,
        endpoint: DEFAULT_OLLAMA_ENDPOINT,
        model: DEFAULT_MODEL,
        timeoutMs: 90_000,
      }),
  });

  it('detects English and generates translation + improvement', async () => {
    const text = 'Hello world, this is a short test.';
    expect(detectLanguage(text)).toBe('en');

    const [translation, improvement] = await Promise.all([
      processor.processMessage(
        {
          type: 'TRANSLATE_TEXT',
          requestId: 101,
          text,
          sourceLanguage: 'en',
          targetLanguage: 'fr',
        },
        undefined,
      ),
      processor.processMessage(
        { type: 'IMPROVE_TEXT', requestId: 102, text, language: 'en' },
        undefined,
      ),
    ]);

    expect(translation.ok).toBe(true);
    if (translation.ok) {
      const translated = (translation.data as { translatedText: string }).translatedText;
      expect(translated.trim().length).toBeGreaterThan(0);
      expect(translated.toLowerCase()).not.toBe(text.toLowerCase());
    }

    expect(improvement.ok).toBe(true);
    if (improvement.ok) {
      const improved = (improvement.data as { improvedText: string }).improvedText;
      expect(improved.trim().length).toBeGreaterThan(0);
    }
  }, 120_000);

  it('detects French and translates to English', async () => {
    const text = 'Bonjour le monde, ceci est un court test.';
    expect(detectLanguage(text)).toBe('fr');

    const [translation, improvement] = await Promise.all([
      processor.processMessage(
        {
          type: 'TRANSLATE_TEXT',
          requestId: 103,
          text,
          sourceLanguage: 'fr',
          targetLanguage: 'en',
        },
        undefined,
      ),
      processor.processMessage(
        { type: 'IMPROVE_TEXT', requestId: 104, text, language: 'fr' },
        undefined,
      ),
    ]);

    expect(translation.ok).toBe(true);
    if (translation.ok) {
      const translated = (translation.data as { translatedText: string }).translatedText;
      expect(translated.trim().length).toBeGreaterThan(0);
      expect(translated.toLowerCase()).not.toBe(text.toLowerCase());
    }

    expect(improvement.ok).toBe(true);
    if (improvement.ok) {
      const improved = (improvement.data as { improvedText: string }).improvedText;
      expect(improved.trim().length).toBeGreaterThan(0);
    }
  }, 120_000);
});
