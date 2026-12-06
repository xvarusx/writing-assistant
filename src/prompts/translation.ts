import { OllamaClientError } from '../shared/errors.ts';
import type { OllamaChatMessage } from './correction.ts';
import { getLanguageName } from '../shared/languages.ts';
import type { LanguageCode } from '../shared/types.ts';

/**
 * Translation prompt template and validation.
 * Supports dynamic source/target languages (top 20 by global usage).
 */

export const TRANSLATION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    translatedText: { type: 'string' },
  },
  required: ['translatedText'],
  additionalProperties: false,
} as const;

export interface TranslationResult {
  translatedText: string;
}

/**
 * Builds the message array for translation request.
 * @param text - Text to translate
 * @param sourceLanguage - Source language (LanguageCode or 'auto')
 * @param targetLanguage - Target language (LanguageCode)
 * @returns OllamaChatMessage array for the chat completion
 */
export function buildTranslationMessages(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
): OllamaChatMessage[] {
  const sourceLangName = getLanguageName(sourceLanguage as 'auto' | LanguageCode);
  const targetLangName = getLanguageName(targetLanguage as LanguageCode);
  const direction = sourceLanguage === 'auto' 
    ? `auto-detected (${sourceLangName})` 
    : sourceLangName;

  const systemContent = [
    `You are a professional translator.`,
    `Translate the following text from ${direction} into ${targetLangName}.`,
    `Requirements:`,
    `- Preserve the original meaning, tone, and intent exactly.`,
    `- Maintain formatting (paragraphs, lists, punctuation).`,
    `- Do not add explanations, notes, or commentary.`,
    `- Use natural, idiomatic ${targetLangName}.`,
    `- If the text contains code, formulas, or proper names, keep them unchanged.`,
    `- Return ONLY a valid JSON object matching {"translatedText": string}.`,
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
 * Validates the translation response from the model.
 * @param rawContent - Raw response from Ollama
 * @param sourceLang - Source language for context
 * @param targetLang - Target language for context
 * @returns Parsed translation result
 * @throws OllamaClientError if response is invalid
 */
export function validateTranslationResponse(
  rawContent: string,
  _sourceLang: string,
  _targetLang: string,
): TranslationResult {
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
  const translatedText = record['translatedText'];

  if (typeof translatedText !== 'string' || translatedText.trim().length === 0) {
    throw new OllamaClientError(
      'INVALID_RESPONSE',
      'Model response must contain a non-empty string "translatedText".',
      { retryable: true },
    );
  }

  return { translatedText: translatedText.trim() };
}