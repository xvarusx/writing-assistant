/**
 * Unicode-aware word tokenizer for spell checking.
 * Handles apostrophes, hyphens, French elisions, and excludes non-prose tokens.
 */

// Types are used via the exported Token interface

// Unicode letter and mark categories
const WORD_CHAR_RE = /[\p{L}\p{M}]/u;

// Characters that can join word parts
const APOSTROPHE_STRAIGHT = "'";
const APOSTROPHE_CURLY = '’';
const HYPHEN = '-';
const JOINERS = new Set([APOSTROPHE_STRAIGHT, APOSTROPHE_CURLY, HYPHEN]);

// Exclusion patterns for non-prose content
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/i;
const EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/;
const NUMBER_RE = /\b\d+(?:[.,]\d+)*(?:[eE][+-]?\d+)?\b/;
const VERSION_RE = /\bv?\d+(?:\.\d+)+(?:-[a-zA-Z0-9]+)?\b/;
const FLAG_RE = /\s--[a-zA-Z][a-zA-Z0-9-]*/g;
const FILE_PATH_RE = /\b(?:[a-zA-Z]:[\\/]|[\\/])(?:[^\\/\s]+[\\/])*[^\\/\s]+\b/;

/**
 * Result of tokenization.
 */
export interface Token {
  /** Original text of the token. */
  text: string;
  /** Normalized form for dictionary lookup (lowercased, straight apostrophes). */
  normalized: string;
  /** Absolute start offset in the source text. */
  start: number;
  /** Absolute end offset in the source text (exclusive). */
  end: number;
  /** Whether this token contains the caret position. */
  containsCaret: boolean;
  /** Reason if excluded from spell checking. */
  excludeReason: ExcludeReason | undefined;
}

export type ExcludeReason =
  | 'url'
  | 'email'
  | 'number'
  | 'version'
  | 'flag'
  | 'file-path'
  | 'code-token'
  | 'too-long'
  | 'dictionary-word'
  | 'session-ignore'
  | 'caret-word';

/**
 * Tokenize text into words suitable for spell checking.
 *
 * @param text - Full text to tokenize
 * @param caretOffset - Current caret position in the text (0 = before first char)
 * @param dictionaryWords - Set of normalized dictionary words to exclude
 * @param sessionIgnoredWords - Set of normalized session-ignored words to exclude
 * @returns Array of tokens with positions and exclusion reasons
 */
export function tokenize(
  text: string,
  caretOffset: number,
  dictionaryWords: ReadonlySet<string> = new Set(),
  sessionIgnoredWords: ReadonlySet<string> = new Set(),
): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  const length = text.length;

  while (index < length) {
    // Skip non-word characters
    while (index < length && !WORD_CHAR_RE.test(text.charAt(index))) {
      index++;
    }
    if (index >= length) break;

    const tokenStart = index;
    let tokenText = '';

    // Build token character by character
    while (index < length) {
      const ch = text.charAt(index);
      if (WORD_CHAR_RE.test(ch)) {
        tokenText += ch;
        index++;
      } else if (JOINERS.has(ch)) {
        // Check if joiner is between word characters
        const nextIndex = index + 1;
        if (nextIndex < length && WORD_CHAR_RE.test(text.charAt(nextIndex))) {
          tokenText += ch;
          index++;
        } else {
          break;
        }
      } else {
        break;
      }
    }

    const tokenEnd = index;
    if (tokenText.length === 0) continue;

    // Normalize: lowercase, straight apostrophes
    const normalized = tokenText.toLowerCase().replace(/[']/g, "'").replace(/[']/g, "'");

    const containsCaret = tokenStart < caretOffset && caretOffset <= tokenEnd;

    // Determine exclusion reason
    let excludeReason: ExcludeReason | undefined;
    if (containsCaret) {
      excludeReason = 'caret-word';
    } else if (URL_RE.test(tokenText)) {
      excludeReason = 'url';
    } else if (EMAIL_RE.test(tokenText)) {
      excludeReason = 'email';
    } else if (VERSION_RE.test(tokenText)) {
      excludeReason = 'version';
    } else if (NUMBER_RE.test(tokenText)) {
      excludeReason = 'number';
    } else if (FLAG_RE.test(tokenText)) {
      excludeReason = 'flag';
    } else if (FILE_PATH_RE.test(tokenText)) {
      excludeReason = 'file-path';
    } else if (isCodeLikeToken(tokenText)) {
      excludeReason = 'code-token';
    } else if (normalized.length > 64) {
      excludeReason = 'too-long';
    } else if (dictionaryWords.has(normalized)) {
      excludeReason = 'dictionary-word';
    } else if (sessionIgnoredWords.has(normalized)) {
      excludeReason = 'session-ignore';
    }

    tokens.push({
      text: tokenText,
      normalized,
      start: tokenStart,
      end: tokenEnd,
      containsCaret,
      excludeReason,
    });
  }

  return tokens;
}

/**
 * Check if a token looks like code (snake_case, camelCase, all-caps acronym, etc.)
 */
function isCodeLikeToken(token: string): boolean {
  // snake_case
  if (/_/.test(token)) return true;
  // camelCase boundary (lowercase followed by uppercase)
  if (/[a-z][A-Z]/.test(token)) return true;
  // All-caps acronym longer than 3 chars (e.g., "HTML", "JSON" but not "I" or "A")
  if (/^[A-Z]{4,}$/.test(token)) return true;
  // Contains digits mixed with letters
  if (/\d/.test(token) && /[a-zA-Z]/.test(token)) return true;
  return false;
}

/**
 * Split text into paragraphs by double newlines.
 * For input/textarea, the entire text is one paragraph.
 */
export function splitParagraphs(text: string): { start: number; end: number; text: string }[] {
  const paragraphs: { start: number; end: number; text: string }[] = [];
  const lines = text.split('\n');
  let currentStart = 0;
  let currentText = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineStart = currentStart;
    const lineEnd = currentStart + line.length;

    if (line.trim() === '' && currentText.trim() !== '') {
      // Empty line ends current paragraph
      paragraphs.push({
        start: currentStart - currentText.length,
        end: lineStart,
        text: currentText,
      });
      currentText = '';
    } else {
      if (currentText.length > 0) {
        currentText += '\n';
      }
      currentText += line;
    }

    currentStart = lineEnd + 1; // +1 for the newline
  }

  if (currentText.trim() !== '') {
    const start = currentStart - currentText.length - 1; // adjust for last newline
    paragraphs.push({ start: Math.max(0, start), end: currentStart - 1, text: currentText });
  }

  // If no paragraphs found (e.g., single line input), treat whole text as one
  if (paragraphs.length === 0 && text.length > 0) {
    paragraphs.push({ start: 0, end: text.length, text });
  }

  return paragraphs;
}
