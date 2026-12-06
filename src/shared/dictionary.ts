/**
 * Personal dictionary normalization and correction protection.
 *
 * Pure string helpers only. The background spell service owns persistence; this
 * module owns validation and the token-level protection invariant.
 */

import { tokenize } from './spell/tokenizer.ts';

export const MAX_DICTIONARY_WORD_LENGTH = 64;
export const MAX_DICTIONARY_ENTRIES = 5000;

const UNICODE_LETTER_RE = /[\p{L}\p{M}]/u;
const EDGE_NON_WORD_RE = /^[^\p{L}\p{M}]+/u;
const EDGE_NON_WORD_END_RE = /[^\p{L}\p{M}]+$/u;
const INTERNAL_WHITESPACE_RE = /\s/;

/**
 * Normalize a word for comparison: Unicode NFC and lowercase. Curly
 * apostrophes are folded to the straight form used by the tokenizer.
 */
export function normalizeDictionaryKey(word: string): string {
  return word
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'");
}

/**
 * Validate and normalize a user dictionary entry while preserving its display
 * capitalization. Returns `null` for empty, letterless, multi-token or
 * over-long input.
 */
export function normalizeDictionaryWord(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  let value = raw.trim().normalize('NFC');
  if (value.length === 0) {
    return null;
  }

  // Punctuation around a word is not part of the entry; joiners inside are.
  value = value.replace(EDGE_NON_WORD_RE, '').replace(EDGE_NON_WORD_END_RE, '');
  if (value.length === 0) {
    return null;
  }

  if (value.length > MAX_DICTIONARY_WORD_LENGTH) {
    return null;
  }
  if (INTERNAL_WHITESPACE_RE.test(value)) {
    return null;
  }
  if (!UNICODE_LETTER_RE.test(value)) {
    return null;
  }

  return value;
}

/**
 * Sanitize a stored dictionary value: keep valid strings, drop invalid
 * entries, deduplicate by comparison key, and cap the list.
 */
export function sanitizePersonalDictionary(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const normalized = normalizeDictionaryWord(entry);
    if (normalized === null) {
      continue;
    }
    const key = normalizeDictionaryKey(normalized);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(normalized);
    if (result.length >= MAX_DICTIONARY_ENTRIES) {
      break;
    }
  }
  return result;
}

/** Build the comparison-key set used by spell checking and protection. */
export function buildDictionaryKeySet(words: readonly string[]): Set<string> {
  const keys = new Set<string>();
  for (const word of words) {
    const key = normalizeDictionaryKey(word);
    if (key.length > 0) {
      keys.add(key);
    }
  }
  return keys;
}

/** Whether a single token is protected by the dictionary. */
export function isDictionaryProtected(word: string, dictionaryKeys: ReadonlySet<string>): boolean {
  if (dictionaryKeys.size === 0) {
    return false;
  }
  return dictionaryKeys.has(normalizeDictionaryKey(word));
}

function countProtectedTokens(
  text: string,
  dictionaryKeys: ReadonlySet<string>,
): Map<string, number> {
  const counts = new Map<string, number>();
  if (dictionaryKeys.size === 0 || text.length === 0) {
    return counts;
  }

  // A negative caret offset disables the "caret word" exclusion so the last
  // token in the text is still counted.
  //
  // Spell-checking exclusions (acronym, URL, email, code) deliberately do not
  // apply here: a user-defined word must stay protected even when it looks
  // code-like, such as an all-caps name. Counting it only when present on both
  // sides keeps this conservative without blocking unrelated corrections.
  for (const token of tokenize(text, -1)) {
    const key = normalizeDictionaryKey(token.normalized);
    if (!dictionaryKeys.has(key)) {
      continue;
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Whether a candidate correction preserves every protected token from the
 * source. A correction that drops or rewrites a protected token must be
 * discarded entirely rather than applied partially.
 */
export function preservesProtectedTokens(
  original: string,
  corrected: string,
  dictionary: readonly string[],
): boolean {
  const keys = buildDictionaryKeySet(dictionary);
  if (keys.size === 0) {
    return true;
  }

  const originalCounts = countProtectedTokens(original, keys);
  if (originalCounts.size === 0) {
    return true;
  }

  const correctedCounts = countProtectedTokens(corrected, keys);
  for (const [key, required] of originalCounts) {
    if ((correctedCounts.get(key) ?? 0) < required) {
      return false;
    }
  }
  return true;
}
