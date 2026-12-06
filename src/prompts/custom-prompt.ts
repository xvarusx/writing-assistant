import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';

/**
 * Custom prompt execution prompt template and validation.
 * Executes arbitrary user instructions with optional context text.
 */

export const CUSTOM_PROMPT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    response: { type: 'string' },
  },
  required: ['response'],
  additionalProperties: false,
} as const;

export interface CustomPromptResult {
  response: string;
}

/**
 * Builds the message array for custom prompt request.
 * @param instruction - User's custom instruction
 * @param contextText - Optional context text (selected or field content)
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildCustomPromptMessages(
  instruction: string,
  contextText?: string,
): OllamaChatMessage[] {
  const systemContent = [
    "You are a helpful AI assistant. Follow the user's instruction exactly.",
    'If context text is provided, use it as the input for your task.',
    'If no context text is provided, execute the instruction on its own.',
    'Return ONLY a valid JSON object matching {"response": string}.',
  ].join('\n');

  const userContent = contextText
    ? `Instruction: ${instruction}\n\nContext text:\n${contextText}`
    : `Instruction: ${instruction}`;

  return [
    { role: 'system', content: systemContent },
    { role: 'user', content: userContent },
  ];
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] !== undefined ? match[1].trim() : trimmed;
}

/**
 * Validates the custom prompt response from the model.
 * @param rawContent - Raw response from Ollama
 * @returns Parsed custom prompt result
 * @throws OllamaClientError if response is invalid
 */
export function validateCustomPromptResponse(rawContent: string): CustomPromptResult {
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
  const response = record['response'];

  if (typeof response !== 'string' || response.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain a non-empty string "response".',
      { retryable: true },
    );
  }

  return { response: response.trim() };
}
