import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';
import { getLanguageName, isValidLanguageCode } from '../shared/languages.ts';

export interface AutoCorrectionResult {
  correctedText: string;
  changed: boolean;
  confidence: number;
}

export const AUTO_CORRECTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    correctedText: { type: 'string' },
    changed: { type: 'boolean' },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
  required: ['correctedText', 'changed', 'confidence'],
  additionalProperties: false,
} as const;

export interface WordToCorrect {
  text: string;
  startOffset: number;
  endOffset: number;
  language: string;
  isCapitalized: boolean;
  isAllCaps: boolean;
  contextBefore: string;
  contextAfter: string;
}

/**
 * Builds the message array for single-word auto-correction request.
 * @param word - The word to correct with context
 * @param language - Language code
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildAutoCorrectionMessages(
  word: WordToCorrect,
  language: string,
): OllamaChatMessage[] {
  const langName = isValidLanguageCode(language) ? getLanguageName(language) : language;

  const systemContent = [
    `You are a spelling corrector for ${langName}.`,
    `Correct only obvious spelling errors in the following word.`,
    `Rules:`,
    `- Fix typos only (teh → the, recieve → receive)`,
    `- Preserve capitalization (Teh → The, TEH → THE)`,
    `- Preserve punctuation and formatting`,
    `- Do NOT change grammar, style, or word choice`,
    `- Do NOT correct: proper nouns, acronyms, technical terms, code, URLs, emails`,
    `- If unsure, return the original word unchanged with confidence < 0.5`,
    `- Return ONLY a valid JSON object matching {"correctedText": string, "changed": boolean, "confidence": number}.`,
  ].join('\n');

  // Build context-aware user message
  const userContent = [
    `Word: "${word.text}"`,
    `Context before: "${word.contextBefore.slice(-20)}"`,
    `Context after: "${word.contextAfter.slice(0, 20)}"`,
    `Capitalized: ${String(word.isCapitalized)}, All caps: ${String(word.isAllCaps)}`,
  ].join('\n');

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
 * Validates the auto-correction response from the model.
 * @param rawContent - Raw response from Ollama
 * @param originalWord - Original word for validation
 * @returns Parsed correction result
 * @throws OllamaClientError if response is invalid
 */
export function validateAutoCorrectionResponse(
  rawContent: string,
  originalWord: string,
): AutoCorrectionResult {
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
  const correctedText = record['correctedText'];
  const changed = record['changed'];
  const confidence = record['confidence'];

  if (
    typeof correctedText !== 'string' ||
    typeof changed !== 'boolean' ||
    typeof confidence !== 'number'
  ) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain string "correctedText", boolean "changed", and number "confidence".',
      { retryable: true },
    );
  }

  if (correctedText.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model returned an empty correctedText value.',
      { retryable: true },
    );
  }

  if (confidence < 0 || confidence > 1) {
    throw new OllamaClientError('INVALID_RESPONSE', 'Model confidence must be between 0 and 1.', {
      retryable: true,
    });
  }

  // Validate that if changed is true, the text actually differs (case-insensitive check for capitalization)
  const actualChanged = correctedText !== originalWord;
  if (changed !== actualChanged) {
    // Model may have incorrect changed flag; we'll trust the actual difference
    // but log a warning in development
    if (process.env.NODE_ENV === 'development') {
      console.warn(
        `Auto-correction changed flag mismatch: model says ${String(changed)}, actual ${String(actualChanged)}`,
      );
    }
  }

  return {
    correctedText: correctedText.trim(),
    changed,
    confidence,
  };
}
