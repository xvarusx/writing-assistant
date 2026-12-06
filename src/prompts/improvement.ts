import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';
import { getLanguageName } from '../shared/languages.ts';
import type { LanguageCode } from '../shared/types.ts';

/**
 * Text improvement prompt template and validation.
 * Improves clarity, flow, and naturalness while preserving meaning.
 * Supports dynamic languages (top 20 by global usage).
 */

export const IMPROVEMENT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    improvedText: { type: 'string' },
  },
  required: ['improvedText'],
  additionalProperties: false,
} as const;

export interface ImprovementResult {
  improvedText: string;
}

/**
 * Builds the message array for text improvement request.
 * @param text - Text to improve
 * @param language - Language of the text (LanguageCode)
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildImprovementMessages(
  text: string,
  language: string,
): OllamaChatMessage[] {
  const langName = getLanguageName(language as 'auto' | LanguageCode);

  const systemContent = [
    `You are an expert editor specializing in ${langName} text improvement.`,
    `Improve the clarity, flow, and naturalness of the following ${langName} text.`,
    `Requirements:`,
    `- Preserve the original meaning, intent, and tone exactly.`,
    `- Fix awkward phrasing, wordiness, and unclear passages.`,
    `- Improve sentence structure and flow.`,
    `- Use more precise and natural vocabulary where appropriate.`,
    `- Maintain formatting (paragraphs, lists, punctuation).`,
    `- Do not add, remove, or change facts, arguments, or opinions.`,
    `- Do not change the writing style (formal/casual) unless it's inconsistent.`,
    `- If the text is already clear and natural, return it with minimal changes.`,
    `- Return ONLY a valid JSON object matching {"improvedText": string}.`,
  ].join('\n');

  return [
    { role: 'system', content: systemContent },
    { role: 'user', content: text },
  ];
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] !== undefined ? match[1].trim() : trimmed;
}

/**
 * Validates the improvement response from the model.
 * @param rawContent - Raw response from Ollama
 * @param language - Language of the text for context
 * @returns Parsed improvement result
 * @throws OllamaClientError if response is invalid
 */
export function validateImprovementResponse(
  rawContent: string,
  _language: string,
): ImprovementResult {
  const candidate = stripJsonFence(rawContent);
  if (candidate.length === 0) {
    throw new OllamaClientError('INVALID_RESPONSE', 'Model returned an empty response.', {
      retryable: true,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch (cause) {
    throw new OllamaClientError('INVALID_RESPONSE', 'Model response is not valid JSON.', {
      retryable: true,
      cause,
    });
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new OllamaClientError('INVALID_RESPONSE', 'Model response JSON must be an object.', {
      retryable: true,
    });
  }

  const record = parsed as Record<string, unknown>;
  const improvedText = record['improvedText'];

  if (typeof improvedText !== 'string' || improvedText.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain a non-empty string "improvedText".',
      { retryable: true },
    );
  }

  return { improvedText: improvedText.trim() };
}