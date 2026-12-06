// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { detectLanguage, getLanguageScores } from '../../src/content/language-detector.ts';

describe('LanguageDetector', () => {
  describe('detectLanguage', () => {
    it('detects English', () => {
      const text = 'The quick brown fox jumps over the lazy dog';
      expect(detectLanguage(text)).toBe('en');
    });

    it('detects French', () => {
      const text = 'Le rapide renard brun saute par-dessus le chien paresseux';
      expect(detectLanguage(text)).toBe('fr');
    });

    it('returns unknown for empty string', () => {
      expect(detectLanguage('')).toBe('unknown');
    });

    it('returns unknown for very short text', () => {
      expect(detectLanguage('Hi')).toBe('unknown');
      expect(detectLanguage('Salut')).toBe('unknown');
    });

    it('returns unknown for code', () => {
      expect(detectLanguage('const x = 1;')).toBe('unknown');
      expect(detectLanguage('function foo() { return 42; }')).toBe('unknown');
    });

    it('returns unknown for URLs', () => {
      expect(detectLanguage('https://example.com')).toBe('unknown');
      expect(detectLanguage('http://test.fr/path')).toBe('unknown');
    });

    it('returns unknown for mixed/ambiguous text', () => {
      // "The le and la" - ambiguous, should be unknown
      expect(detectLanguage('The le and la')).toBe('unknown');
    });

    it('detects English with contractions', () => {
      expect(detectLanguage("I don't know what you're talking about")).toBe('en');
      expect(detectLanguage("We're going to the store")).toBe('en');
    });

    it('detects French with accents', () => {
      expect(detectLanguage("C'est une très belle journée")).toBe('fr');
      expect(detectLanguage('Où est-ce que tu vas ?')).toBe('fr');
    });

    it('handles long English text', () => {
      const text =
        'The quick brown fox jumps over the lazy dog. The dog was not amused by the fox. ' +
        'This is a longer piece of text that should definitely be detected as English. ' +
        'We can add more sentences to make it even clearer. The language detector should work well.';
      expect(detectLanguage(text)).toBe('en');
    });

    it('handles long French text', () => {
      const text =
        "Le rapide renard brun saute par-dessus le chien paresseux. Le chien n'était pas amusé. " +
        "C'est un texte plus long qui devrait être détecté comme français. " +
        'Nous pouvons ajouter plus de phrases pour le rendre encore plus clair. Le détecteur devrait bien fonctionner.';
      expect(detectLanguage(text)).toBe('fr');
    });

    it('handles numbers and punctuation gracefully', () => {
      expect(detectLanguage('The price is $19.99 for 3 items.')).toBe('en');
      expect(detectLanguage('Le prix est de 19,99 € pour 3 articles.')).toBe('fr');
    });
  });

  describe('getLanguageScores', () => {
    it('returns scores for English text', () => {
      const scores = getLanguageScores('The quick brown fox');
      expect(scores.en).toBeGreaterThan(scores.fr);
      expect(scores.en).toBeGreaterThan(0);
    });

    it('returns scores for French text', () => {
      const scores = getLanguageScores('Le rapide renard brun');
      expect(scores.fr).toBeGreaterThan(scores.en);
      expect(scores.fr).toBeGreaterThan(0);
    });

    it('returns zero scores for empty text', () => {
      const scores = getLanguageScores('');
      expect(scores.en).toBe(0);
      expect(scores.fr).toBe(0);
    });

    it('returns low scores for code', () => {
      const scores = getLanguageScores('const x = 1;');
      expect(scores.en).toBeLessThan(0.1);
      expect(scores.fr).toBeLessThan(0.1);
    });
  });

  describe('Edge cases', () => {
    it('handles text with only stopwords', () => {
      expect(detectLanguage('the and of to a in')).toBe('en');
      expect(detectLanguage('le la les de et à')).toBe('fr');
    });

    it('handles text with HTML entities', () => {
      expect(detectLanguage('The quick brown fox & the lazy dog')).toBe('en');
    });

    it('handles mixed case', () => {
      expect(detectLanguage('THE QUICK BROWN FOX')).toBe('en');
      expect(detectLanguage('LE RAPIDE RENARD BRUN')).toBe('fr');
    });

    it('handles text with emojis', () => {
      expect(detectLanguage('The quick brown fox 🦊')).toBe('en');
      expect(detectLanguage('Le rapide renard 🦊')).toBe('fr');
    });
  });
});
