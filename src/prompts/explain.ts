import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';

/**
 * Text explanation prompt template and validation.
 * Breaks down complex concepts into plain language.
 */

export const EXPLAIN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    explanation: { type: 'string' },
  },
  required: ['explanation'],
  additionalProperties: false,
} as const;

export interface ExplainResult {
  explanation: string;
}

/**
 * Builds the message array for text explanation request.
 * @param text - Text to explain
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildExplainMessages(text: string): OllamaChatMessage[] {
  const systemContent = [
    'You are an expert at explaining complex concepts in simple terms.',
    'Explain the following text in plain language, breaking down any complex concepts, jargon, technical terms, or dense writing.',
    'Requirements:',
    '- Define technical terms, acronyms, and jargon.',
    '- Break down complex ideas into simple, digestible explanations.',
    '- Use analogies or examples where helpful.',
    '- Maintain a clear, accessible tone suitable for a general audience.',
    '- Preserve the factual accuracy of the original text.',
    '- Do not add information not present in the source.',
    '- Return ONLY a valid JSON object matching {"explanation": string}.',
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
 * Validates the explanation response from the model.
 * @param rawContent - Raw response from Ollama
 * @returns Parsed explanation result
 * @throws OllamaClientError if response is invalid
 */
export function validateExplainResponse(rawContent: string): ExplainResult {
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
  const explanation = record['explanation'];

  if (typeof explanation !== 'string' || explanation.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain a non-empty string "explanation".',
      { retryable: true },
    );
  }

  return { explanation: explanation.trim() };
}
