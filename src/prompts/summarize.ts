import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';

/**
 * Text summarization prompt template and validation.
 * Produces concise key takeaways as bullet points.
 */

export const SUMMARIZE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
  },
  required: ['summary'],
  additionalProperties: false,
} as const;

export interface SummarizeResult {
  summary: string;
}

/**
 * Builds the message array for text summarization request.
 * @param text - Text to summarize
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildSummarizeMessages(text: string): OllamaChatMessage[] {
  const systemContent = [
    'You are an expert summarizer.',
    'Summarize the following text concisely, highlighting the main points as bullet points.',
    'Requirements:',
    '- Extract the key takeaways and main arguments.',
    '- Present as 3-7 bullet points.',
    '- Each bullet should be one clear sentence.',
    '- Preserve the original meaning and emphasis.',
    '- Do not add information not present in the source.',
    '- Do not include meta-commentary or introductory phrases.',
    '- Return ONLY a valid JSON object matching {"summary": string}.',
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
 * Validates the summarization response from the model.
 * @param rawContent - Raw response from Ollama
 * @returns Parsed summarization result
 * @throws OllamaClientError if response is invalid
 */
export function validateSummarizeResponse(rawContent: string): SummarizeResult {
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
  const summary = record['summary'];

  if (typeof summary !== 'string' || summary.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain a non-empty string "summary".',
      { retryable: true },
    );
  }

  return { summary: summary.trim() };
}
