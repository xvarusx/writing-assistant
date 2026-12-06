import { describe, expect, it } from 'vitest';
import {
  buildDictionaryKeySet,
  isDictionaryProtected,
  normalizeDictionaryKey,
  normalizeDictionaryWord,
  preservesProtectedTokens,
  sanitizePersonalDictionary,
} from '../../src/shared/dictionary.ts';

describe('normalizeDictionaryWord', () => {
  it('preserves display capitalization and trims whitespace', () => {
    expect(normalizeDictionaryWord('  Oussema  ')).toBe('Oussema');
    expect(normalizeDictionaryWord('café')).toBe('café');
  });

  it('strips edge punctuation but keeps internal joiners', () => {
    expect(normalizeDictionaryWord('"word".')).toBe('word');
    expect(normalizeDictionaryWord('-state-of-the-art-')).toBe('state-of-the-art');
    expect(normalizeDictionaryWord("l'été")).toBe("l'été");
  });

  it('rejects empty, letterless, multi-token and over-long entries', () => {
    expect(normalizeDictionaryWord('')).toBeNull();
    expect(normalizeDictionaryWord('   ')).toBeNull();
    expect(normalizeDictionaryWord('123')).toBeNull();
    expect(normalizeDictionaryWord('---')).toBeNull();
    expect(normalizeDictionaryWord('two words')).toBeNull();
    expect(normalizeDictionaryWord('a'.repeat(65))).toBeNull();
    expect(normalizeDictionaryWord(7)).toBeNull();
  });

  it('normalizes Unicode composition for comparison', () => {
    expect(normalizeDictionaryKey('cafe\u0301')).toBe('café');
    expect(normalizeDictionaryKey('OUSSEMA')).toBe('oussema');
  });
});

describe('sanitizePersonalDictionary', () => {
  it('drops invalid entries and deduplicates by case-insensitive key', () => {
    expect(
      sanitizePersonalDictionary(['Oussema', 'oussema', ' WORD ', '123', '', 'KuBErnetes']),
    ).toEqual(['Oussema', 'WORD', 'KuBErnetes']);
  });

  it('returns an empty list for non-array values', () => {
    expect(sanitizePersonalDictionary('word')).toEqual([]);
    expect(sanitizePersonalDictionary(null)).toEqual([]);
  });
});

describe('dictionary protection', () => {
  const dictionary = ['Oussema', 'café', 'state-of-the-art'];

  it('matches whole tokens case-insensitively', () => {
    const keys = buildDictionaryKeySet(dictionary);
    expect(isDictionaryProtected('OUSSEMA', keys)).toBe(true);
    expect(isDictionaryProtected('oussema', keys)).toBe(true);
    expect(isDictionaryProtected('cafe', keys)).toBe(false);
  });

  it('does not protect longer tokens that merely contain an entry', () => {
    const keys = buildDictionaryKeySet(dictionary);
    expect(isDictionaryProtected('oussema2', keys)).toBe(false);
    expect(isDictionaryProtected('supercafé', keys)).toBe(false);
  });

  it('allows a correction that keeps protected tokens', () => {
    expect(
      preservesProtectedTokens(
        'Oussema wrote teh report about café.',
        'Oussema wrote the report about café.',
        dictionary,
      ),
    ).toBe(true);
  });

  it('rejects a correction that drops or rewrites a protected token', () => {
    expect(
      preservesProtectedTokens(
        'Oussema wrote teh report.',
        'Ousseman wrote the report.',
        dictionary,
      ),
    ).toBe(false);
    expect(preservesProtectedTokens('café is good', 'cafe is good', dictionary)).toBe(false);
  });

  it('does not protect the parts of a joined token', () => {
    expect(
      preservesProtectedTokens(
        'The state-of-the-art tool works.',
        'The state-of-the-art tool works well.',
        dictionary,
      ),
    ).toBe(true);
    expect(
      preservesProtectedTokens(
        'The state-of-the-art tool works.',
        'The state of the art tool works.',
        dictionary,
      ),
    ).toBe(false);
  });

  it('is a no-op for an empty dictionary', () => {
    expect(preservesProtectedTokens('teh', 'the', [])).toBe(true);
  });
});
