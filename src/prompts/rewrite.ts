import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';
import type { RewriteOptionId } from '../shared/types.ts';

/**
 * Text rewriting prompt template and validation.
 * Rewrites text with specific style variations.
 */

export const REWRITE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    rewrittenText: { type: 'string' },
  },
  required: ['rewrittenText'],
  additionalProperties: false,
} as const;

export interface RewriteResult {
  rewrittenText: string;
}

/**
 * Gets the prompt intent for a rewrite variant.
 * @param variant - The rewrite variant
 * @returns The prompt intent string
 */
function getRewriteIntent(variant: RewriteOptionId): string {
  switch (variant) {
    case 'improve_clarity':
      return 'Rewrite the following text to improve clarity, flow, and grammar while keeping the original meaning.';
    case 'fix_grammar':
      return 'Fix grammar, punctuation, and spelling errors in the following text while preserving the original meaning.';
    case 'make_professional':
      return 'Rewrite the following text in a professional, formal tone suitable for business communication.';
    case 'shorten':
      return 'Shorten the following text while preserving the key meaning and important details.';
    case 'expand':
      return 'Expand the following text with more detail, examples, and explanation.';
    default:
      return 'Rewrite the following text to improve clarity, flow, and grammar while keeping the original meaning.';
  }
}

/**
 * Builds the message array for text rewriting request.
 * @param text - Text to rewrite
 * @param variant - The rewrite variant to apply
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildRewriteMessages(text: string, variant: RewriteOptionId): OllamaChatMessage[] {
  const intent = getRewriteIntent(variant);

  const systemContent = [
    `You are an expert editor. ${intent}`,
    'Requirements:',
    '- Preserve the original meaning and key information.',
    '- Apply the specified style transformation.',
    '- Maintain factual accuracy.',
    '- Do not add information not present in the source.',
    '- Return ONLY a valid JSON object matching {"rewrittenText": string}.',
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
 * Validates the rewrite response from the model.
 * @param rawContent - Raw response from Ollama
 * @returns Parsed rewrite result
 * @throws OllamaClientError if response is invalid
 */
export function validateRewriteResponse(rawContent: string): RewriteResult {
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
  const rewrittenText = record['rewrittenText'];

  if (typeof rewrittenText !== 'string' || rewrittenText.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain a non-empty string "rewrittenText".',
      { retryable: true },
    );
  }

  return { rewrittenText: rewrittenText.trim() };
}
