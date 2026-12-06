import { describe, expect, it } from 'vitest';
import {
  buildCorrectionMessages,
  CORRECTION_SYSTEM_PROMPT,
  validateCorrectionResponse,
} from '../../src/prompts/correction.ts';
import { OllamaClientError } from '../../src/shared/errors.ts';

describe('correction prompt', () => {
  it('includes core proofreading rules and raw user text', () => {
    const messages = buildCorrectionMessages('Bonjour je suis content', 'fr');
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain(CORRECTION_SYSTEM_PROMPT);
    expect(messages[0]?.content).toContain('French');
    expect(messages[1]).toEqual({
      role: 'user',
      content: 'Bonjour je suis content',
    });
  });

  it('supports English and auto language modes', () => {
    const enMessages = buildCorrectionMessages('Hello world', 'en');
    const autoMessages = buildCorrectionMessages('Hello world', 'auto');

    expect(enMessages[0]?.content).toContain('English');
    expect(autoMessages[0]?.content).toContain(
      'Supported languages: English, Spanish, Chinese, Hindi, French, Arabic, Bengali, Portuguese, Russian, Urdu, Indonesian, German, Japanese, Marathi, Telugu, Turkish, Tamil, Vietnamese, Korean, Italian',
    );
  });
});

describe('validateCorrectionResponse', () => {
  it('accepts valid structured JSON and computes changed accurately', () => {
    const result = validateCorrectionResponse(
      JSON.stringify({ correctedText: 'Hello, world!', changed: false }),
      'Hello world!',
    );
    expect(result).toEqual({
      correctedText: 'Hello, world!',
      changed: true,
    });
  });

  it('strips optional markdown json code fences', () => {
    const raw = '```json\n{"correctedText": "Texte correct.", "changed": false}\n```';
    const result = validateCorrectionResponse(raw, 'Texte correct.');
    expect(result).toEqual({
      correctedText: 'Texte correct.',
      changed: false,
    });
  });

  it('rejects empty, malformed, or out-of-schema responses', () => {
    const invalidCases = [
      '',
      '   ',
      'Here is the corrected text: Hello',
      '["array"]',
      '{"correctedText": 123, "changed": true}',
      '{"correctedText": "ok", "changed": "yes"}',
      '{"correctedText": "   ", "changed": true}',
    ];

    for (const payload of invalidCases) {
      expect(() => validateCorrectionResponse(payload, 'original text')).toThrow(OllamaClientError);
    }
  });

  it('rejects runaway hallucinated output exceeding length bounds', () => {
    const oversized = 'word '.repeat(200);
    expect(() =>
      validateCorrectionResponse(
        JSON.stringify({ correctedText: oversized, changed: true }),
        'short input',
      ),
    ).toThrow(OllamaClientError);
  });
});
