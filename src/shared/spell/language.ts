/**
 * Paragraph-level language detection for spell checking.
 * Uses stopword scoring + character-level signals for short text.
 * Never produces cross-language suggestions.
 */

import type {
  SpellingLanguage,
  SpellingDetectedLanguage,
  SpellingFallbackLanguage,
} from './types.ts';

// Re-export the stopword sets from the existing language detector for consistency
const EN_STOPWORDS = new Set([
  'the',
  'and',
  'of',
  'to',
  'a',
  'in',
  'that',
  'is',
  'it',
  'for',
  'on',
  'with',
  'as',
  'at',
  'by',
  'this',
  'from',
  'or',
  'an',
  'be',
  'are',
  'was',
  'were',
  'been',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'could',
  'should',
  'may',
  'might',
  'must',
  'can',
  'shall',
  'about',
  'into',
  'through',
  'during',
  'before',
  'after',
  'above',
  'below',
  'between',
  'among',
  'under',
  'over',
  'again',
  'further',
  'then',
  'once',
  'here',
  'there',
  'when',
  'where',
  'why',
  'how',
  'all',
  'any',
  'both',
  'each',
  'few',
  'more',
  'most',
  'other',
  'some',
  'such',
  'no',
  'nor',
  'not',
  'only',
  'own',
  'same',
  'so',
  'than',
  'too',
  'very',
  'just',
  'now',
  'but',
  'if',
  'then',
  'else',
  'when',
  'while',
  'because',
  'since',
  'until',
  'first',
  'last',
  'next',
  'previous',
  'current',
  'new',
  'old',
  'same',
  'different',
  'other',
  'another',
  'each',
  'every',
  'all',
  'some',
  'any',
  'no',
  'none',
  'both',
  'either',
  'neither',
  'one',
  'two',
  'three',
  'four',
  'five',
  'many',
  'much',
  'few',
  'several',
  'most',
  'more',
  'less',
  'least',
  'very',
  'quite',
  'rather',
  'pretty',
  'really',
  'truly',
  'actually',
  'certainly',
  'definitely',
  'probably',
  'possibly',
  'maybe',
  'perhaps',
]);

const FR_STOPWORDS = new Set([
  'le',
  'la',
  'les',
  'de',
  'et',
  'à',
  'un',
  'une',
  'est',
  'qui',
  'que',
  'dans',
  'pour',
  'sur',
  'avec',
  'par',
  'ce',
  'cette',
  'ces',
  'son',
  'sa',
  'ses',
  'mon',
  'ma',
  'mes',
  'ton',
  'ta',
  'tes',
  'notre',
  'votre',
  'leur',
  'ils',
  'elles',
  'nous',
  'vous',
  'je',
  'tu',
  'il',
  'elle',
  'on',
  'me',
  'te',
  'se',
  'y',
  'en',
  'du',
  'au',
  'aux',
  'des',
  'mais',
  'ou',
  'donc',
  'car',
  'or',
  'ni',
  'plus',
  'moins',
  'très',
  'bien',
  'mal',
  'peu',
  'beaucoup',
  'aussi',
  'alors',
  'quand',
  'où',
  'comment',
  'pourquoi',
  'si',
  'comme',
  'sans',
  'sous',
  'entre',
  'vers',
  'depuis',
  'pendant',
  'avant',
  'après',
  'contre',
  'chez',
  'devant',
  'derrière',
  'loin',
  'près',
  'ici',
  'là',
  'maintenant',
  "aujourd'hui",
  'hier',
  'demain',
  'depuis',
  "jusqu'à",
  'toujours',
  'souvent',
  'parfois',
  'rarement',
  'jamais',
  'déjà',
  'encore',
  'bientôt',
  'tard',
  'tôt',
  'longtemps',
  'brèvement',
  'vite',
  'lentement',
]);

const WORD_RE = /\b[a-zàâçéèêëîïôûùüÿñæœ']+\b/gi;

// French-specific character signals
const FR_DIACRITICS = /[àâçéèêëîïôûùüÿœæ]/;
const FR_SEQUENCES = ['qu', 'ai', 'on', 'es', 'ent', 'tion', 'eau', 'ou', 'eu', 'au'];
const EN_SEQUENCES = ['th', 'he', 'in', 'er', 'ing', 'ed', 'tion', 'ou', 'ea', 'of'];

const MIN_CONFIDENCE = 0.05;
const MIN_MARGIN = 0.02;
const MIN_CHARS_FOR_STOPWORD = 20;

export interface LanguageScores {
  en: number;
  fr: number;
}

export interface ParagraphLanguageResult {
  language: SpellingDetectedLanguage;
  scores: LanguageScores;
  charSignals: { en: number; fr: number };
}

/**
 * Score text against stopword sets.
 */
function scoreStopwords(text: string, stopwords: Set<string>): number {
  const words = text.match(WORD_RE);
  if (!words || words.length === 0) return 0;
  let matches = 0;
  for (const w of words) {
    if (stopwords.has(w.toLowerCase())) matches++;
  }
  return matches / words.length;
}

/**
 * Score text using character-level n-gram signals.
 * Useful for short text where stopwords are sparse.
 */
function scoreCharSignals(text: string): { en: number; fr: number } {
  const lower = text.toLowerCase();
  let enSignals = 0;
  let frSignals = 0;
  let total = 0;

  for (const seq of EN_SEQUENCES) {
    const count = (lower.match(new RegExp(seq, 'g')) || []).length;
    enSignals += count;
    total += count;
  }
  for (const seq of FR_SEQUENCES) {
    const count = (lower.match(new RegExp(seq, 'g')) || []).length;
    frSignals += count;
    total += count;
  }

  // French diacritics are a strong signal
  if (FR_DIACRITICS.test(lower)) {
    frSignals += 3;
    total += 3;
  }

  return total > 0 ? { en: enSignals / total, fr: frSignals / total } : { en: 0, fr: 0 };
}

/**
 * Detect language of a single paragraph.
 * Returns 'en', 'fr', or 'unknown'.
 */
export function detectParagraphLanguage(text: string): ParagraphLanguageResult {
  const stopwordScores = {
    en: scoreStopwords(text, EN_STOPWORDS),
    fr: scoreStopwords(text, FR_STOPWORDS),
  };

  const charSignals = scoreCharSignals(text);

  // Combine scores: stopwords weighted more for longer text, chars for shorter
  const textLength = text.trim().length;
  const stopwordWeight = textLength >= MIN_CHARS_FOR_STOPWORD ? 0.7 : 0.3;
  const charWeight = 1 - stopwordWeight;

  const combined = {
    en: stopwordScores.en * stopwordWeight + charSignals.en * charWeight,
    fr: stopwordScores.fr * stopwordWeight + charSignals.fr * charWeight,
  };

  let language: SpellingDetectedLanguage = 'unknown';
  if (combined.en > combined.fr + MIN_MARGIN && combined.en > MIN_CONFIDENCE) {
    language = 'en';
  } else if (combined.fr > combined.en + MIN_MARGIN && combined.fr > MIN_CONFIDENCE) {
    language = 'fr';
  }

  return { language, scores: combined, charSignals };
}

/**
 * Compute the dominant language of a field from its paragraph results.
 * Returns the majority confidently detected language, or 'unknown'.
 */
export function computeDominantLanguage(
  paragraphs: ParagraphLanguageResult[],
): SpellingDetectedLanguage {
  let enCount = 0;
  let frCount = 0;

  for (const p of paragraphs) {
    if (p.language === 'en') enCount++;
    else if (p.language === 'fr') frCount++;
  }

  if (enCount > frCount) return 'en';
  if (frCount > enCount) return 'fr';
  return 'unknown';
}

/**
 * Resolve the effective checking language for a paragraph.
 * Priority: paragraph detection > dominant field language > defaultLanguage > 'unknown'
 */
export function resolveParagraphLanguage(
  paragraphResult: ParagraphLanguageResult,
  dominantLanguage: SpellingDetectedLanguage,
  defaultLanguage: SpellingFallbackLanguage,
): SpellingLanguage | 'unknown' {
  // Paragraph has confident detection
  if (paragraphResult.language !== 'unknown') {
    return paragraphResult.language;
  }

  // Fall back to dominant field language
  if (dominantLanguage !== 'unknown') {
    return dominantLanguage;
  }

  // Fall back to user's configured default
  if (defaultLanguage === 'en' || defaultLanguage === 'fr') {
    return defaultLanguage;
  }

  // Auto mode with no confident detection - don't guess
  return 'unknown';
}

/**
 * Check if a language is supported for spell checking.
 */
export function isSupportedLanguage(lang: string): lang is SpellingLanguage {
  return lang === 'en' || lang === 'fr';
}
