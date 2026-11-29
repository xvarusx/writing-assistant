import { describe, expect, it } from 'vitest';
import { OllamaClient } from '../../src/background/ollama-client.ts';
import { DEFAULT_MODEL, DEFAULT_OLLAMA_ENDPOINT } from '../../src/shared/default.ts';

describe('Ollama live integration (qwen3:4b)', () => {
  const client = new OllamaClient({
    endpoint: DEFAULT_OLLAMA_ENDPOINT,
    model: DEFAULT_MODEL,
    timeoutMs: 30_000,
  });

  it('connects to local Ollama and detects qwen3:4b', async () => {
    const status = await client.checkConnection();
    expect(status.connected).toBe(true);
    expect(status.hasConfiguredModel).toBe(true);
    expect(status.availableModels.some((m) => m.name === DEFAULT_MODEL)).toBe(true);
  });

  it('corrects English spelling and grammar while preserving meaning', async () => {
    const input =
      'Hello, I am very intersted in this opprotunity and I has five years of experience.';
    const result = await client.correctText({
      text: input,
      language: 'en',
      requestId: 1,
    });

    expect(result.changed).toBe(true);
    expect(result.correctedText.toLowerCase()).toContain('interested');
    expect(result.correctedText.toLowerCase()).toContain('opportunity');
    expect(result.correctedText.toLowerCase()).toContain('have five years');
  }, 30_000);

  it('corrects French spelling, accents, and grammar while preserving meaning', async () => {
    const input =
      "Bonjour, je suis tres interesse par cette opportunite et j'ai envoyer mon dossier hier.";
    const result = await client.correctText({
      text: input,
      language: 'fr',
      requestId: 2,
    });

    expect(result.changed).toBe(true);
    expect(result.correctedText).toMatch(/très/i);
    expect(result.correctedText).toMatch(/intéressé/i);
    expect(result.correctedText).toMatch(/opportunité/i);
    expect(result.correctedText).toMatch(/envoyé/i);
  }, 30_000);

  it('handles missing model errors gracefully', async () => {
    const missingClient = new OllamaClient({
      endpoint: DEFAULT_OLLAMA_ENDPOINT,
      model: 'nonexistent-model-xyz:latest',
      timeoutMs: 10_000,
    });

    await expect(
      missingClient.correctText({ text: 'This is a valid test sentence.' }),
    ).rejects.toMatchObject({
      code: 'MODEL_NOT_FOUND',
    });
  });
});
