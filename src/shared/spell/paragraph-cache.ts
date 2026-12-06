/**
 * Paragraph-level cache for spell checking.
 * Uses FNV-1a hash for fast comparison, LRU eviction, and revision-based invalidation.
 */

import type { SpellParagraphResult, SpellingDetectedLanguage } from './types.ts';

const MAX_CACHED_FIELDS = 16;

/**
 * 32-bit FNV-1a hash for stable, fast string hashing.
 */
export function fnv1aHash(str: string): number {
  let hash = 0x811c9dc5; // FNV offset basis
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193); // FNV prime
  }
  return hash >>> 0; // unsigned 32-bit
}

/**
 * Compute a cache key for a paragraph.
 * Includes text hash, language, and dictionary revision.
 */
export function computeParagraphKey(
  text: string,
  language: SpellingDetectedLanguage,
  dictionaryRevision: number,
): number {
  // Combine text hash with language and revision
  const textHash = fnv1aHash(text);
  const langHash = language === 'en' ? 1 : language === 'fr' ? 2 : 0;
  return fnv1aHash(`${String(textHash)}:${String(langHash)}:${String(dictionaryRevision)}`);
}

/**
 * Cached paragraph result.
 */
export interface CachedParagraph {
  key: number;
  paragraphId: string;
  result: SpellParagraphResult;
}

/**
 * Field-level cache entry.
 */
export interface FieldCacheEntry {
  fieldKey: string;
  paragraphs: Map<string, CachedParagraph>; // paragraphId -> cached
  lastAccessed: number;
}

/**
 * Global paragraph cache with LRU eviction.
 */
export class ParagraphCache {
  private fields = new Map<string, FieldCacheEntry>();
  private dictionaryRevision = 0;
  private accessCounter = 0;

  /**
   * Get or create a field cache entry.
   */
  private getField(fieldKey: string): FieldCacheEntry {
    let entry = this.fields.get(fieldKey);
    if (!entry) {
      entry = {
        fieldKey,
        paragraphs: new Map(),
        lastAccessed: this.accessCounter++,
      };
      this.fields.set(fieldKey, entry);
      this.evictIfNeeded();
    }
    entry.lastAccessed = this.accessCounter++;
    return entry;
  }

  /**
   * Evict least recently used field if over capacity.
   */
  private evictIfNeeded(): void {
    if (this.fields.size <= MAX_CACHED_FIELDS) return;

    let oldestKey: string | null = null;
    let oldestAccess = Infinity;

    for (const [key, entry] of this.fields) {
      if (entry.lastAccessed < oldestAccess) {
        oldestAccess = entry.lastAccessed;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.fields.delete(oldestKey);
    }
  }

  /**
   * Get cached paragraph result if available.
   * Returns null if not cached or key mismatch.
   */
  get(
    fieldKey: string,
    paragraphId: string,
    text: string,
    language: SpellingDetectedLanguage,
  ): SpellParagraphResult | null {
    const entry = this.fields.get(fieldKey);
    if (!entry) return null;

    const key = computeParagraphKey(text, language, this.dictionaryRevision);
    const cached = entry.paragraphs.get(paragraphId);
    if (!cached || cached.key !== key) {
      return null;
    }
    return cached.result;
  }

  /**
   * Store a paragraph result in the cache.
   */
  set(
    fieldKey: string,
    paragraphId: string,
    text: string,
    language: SpellingDetectedLanguage,
    result: SpellParagraphResult,
  ): void {
    const entry = this.getField(fieldKey);
    const key = computeParagraphKey(text, language, this.dictionaryRevision);
    entry.paragraphs.set(paragraphId, { key, paragraphId, result });
  }

  /**
   * Clear cache for a specific field (e.g., on focus out or SPELL_RESET).
   */
  clearField(fieldKey: string): void {
    this.fields.delete(fieldKey);
  }

  /**
   * Clear all cached fields.
   */
  clearAll(): void {
    this.fields.clear();
  }

  /**
   * Increment dictionary revision to invalidate all cached results.
   * Called when personal dictionary changes.
   */
  bumpDictionaryRevision(): void {
    this.dictionaryRevision++;
    // Also clear all cached paragraphs since dictionary words affect exclusion
    this.clearAll();
  }

  /**
   * Get current dictionary revision.
   */
  getDictionaryRevision(): number {
    return this.dictionaryRevision;
  }

  /**
   * Get stats for debugging.
   */
  getStats(): { fields: number; totalParagraphs: number; revision: number } {
    let totalParagraphs = 0;
    for (const entry of this.fields.values()) {
      totalParagraphs += entry.paragraphs.size;
    }
    return {
      fields: this.fields.size,
      totalParagraphs,
      revision: this.dictionaryRevision,
    };
  }
}

/**
 * Global singleton instance.
 */
export const paragraphCache = new ParagraphCache();
