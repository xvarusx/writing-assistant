/**
 * Background spell-checking service.
 * Manages WASM Hunspell lifecycle, dictionary loading, and message handlers.
 */

import { loadModule } from 'hunspell-asm';
import { getChromeApi } from '../shared/storage.ts';
import {
  MAX_DICTIONARY_ENTRIES,
  MAX_DICTIONARY_WORD_LENGTH,
  normalizeDictionaryKey,
  normalizeDictionaryWord,
  sanitizePersonalDictionary,
} from '../shared/dictionary.ts';
import { paragraphCache } from '../shared/spell/paragraph-cache.ts';
import { tokenize, splitParagraphs } from '../shared/spell/tokenizer.ts';
import {
  detectParagraphLanguage,
  computeDominantLanguage,
  resolveParagraphLanguage,
} from '../shared/spell/language.ts';
import type {
  SpellParagraphResult,
  SpellCheckedWord,
  SpellingLanguage,
  LiveSpellingErrorEnvelope,
  SpellCheckRequest,
  SpellCheckResponseData,
  SpellSuggestRequest,
  SpellSuggestResponseData,
  SpellResetRequest,
  SpellResetResponseData,
  GetDictionaryRequest,
  AddDictionaryWordRequest,
  RemoveDictionaryWordRequest,
  DictionaryResponse,
} from '../shared/spell/types.ts';
import type { ExtensionResponse } from '../shared/messages.ts';

// WASM Hunspell factory interface
interface HunspellFactory {
  mountBuffer: (buffer: Uint8Array, name: string) => unknown;
  create: (affPath: unknown, dicPath: unknown) => HunspellInstance;
}

interface HunspellInstance {
  spell: (word: string) => boolean;
  suggest: (word: string) => string[];
  addWord: (word: string) => void;
  removeWord: (word: string) => void;
  dispose: () => void;
}

interface SpellCheckerState {
  status: 'idle' | 'loading' | 'ready' | 'unavailable';
  factory: HunspellFactory | null;
  enDict: HunspellInstance | null;
  frDict: HunspellInstance | null;
  error: string | null;
}

const DICTIONARY_FILES = {
  en: { aff: 'spell/en.aff', dic: 'spell/en.dic' },
  fr: { aff: 'spell/fr.aff', dic: 'spell/fr.dic' },
};

const PERSONAL_DICTIONARY_KEY = 'personalDictionary';

const spellState: SpellCheckerState = {
  status: 'idle',
  factory: null,
  enDict: null,
  frDict: null,
  error: null,
};

let initPromise: Promise<void> | null = null;

/**
 * Initialize the WASM spell checker.
 * Loads the Hunspell WASM module and mounts dictionary files.
 */
async function initializeChecker(): Promise<void> {
  if (spellState.status === 'ready') return;
  if (spellState.status === 'loading' && initPromise) return initPromise;

  spellState.status = 'loading';
  spellState.error = null;

  initPromise = (async () => {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.getURL) {
      throw new Error('Chrome runtime not available');
    }

    try {
      // Load WASM module
      const factory = await loadModule();
      spellState.factory = factory as unknown as HunspellFactory;

      // Mount dictionary files
      const enAff = factory.mountBuffer(
        await fetchDict(chromeApi.runtime.getURL(DICTIONARY_FILES.en.aff)),
        'en.aff',
      );
      const enDic = factory.mountBuffer(
        await fetchDict(chromeApi.runtime.getURL(DICTIONARY_FILES.en.dic)),
        'en.dic',
      );
      const frAff = factory.mountBuffer(
        await fetchDict(chromeApi.runtime.getURL(DICTIONARY_FILES.fr.aff)),
        'fr.aff',
      );
      const frDic = factory.mountBuffer(
        await fetchDict(chromeApi.runtime.getURL(DICTIONARY_FILES.fr.dic)),
        'fr.dic',
      );

      // Create dictionary instances
      spellState.enDict = factory.create(enAff, enDic);
      spellState.frDict = factory.create(frAff, frDic);

      spellState.status = 'ready';
      spellState.error = null;
    } catch (err) {
      spellState.status = 'unavailable';
      spellState.error = err instanceof Error ? err.message : 'Unknown error';
      spellState.factory = null;
      spellState.enDict = null;
      spellState.frDict = null;
      throw err;
    }
  })();

  try {
    await initPromise;
  } catch (error) {
    // Error already stored in spellState; rethrow the original failure.
    throw error instanceof Error ? error : new Error('Spell checker initialization failed');
  } finally {
    initPromise = null;
  }
}

/**
 * Fetch a dictionary file as Uint8Array.
 */
async function fetchDict(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${String(response.status)}`);
  }
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Get the Hunspell instance for a language.
 * Initializes checker if needed.
 */
function getDict(lang: SpellingLanguage): HunspellInstance | null {
  if (spellState.status !== 'ready') return null;
  return lang === 'en' ? spellState.enDict : spellState.frDict;
}

/**
 * Check spelling of a word.
 */
function checkWord(word: string, lang: SpellingLanguage): boolean {
  const dict = getDict(lang);
  if (!dict) return true; // Treat as correct if checker unavailable
  return dict.spell(word);
}

/**
 * Get suggestions for a misspelled word.
 */
function getSuggestions(word: string, lang: SpellingLanguage): string[] {
  const dict = getDict(lang);
  if (!dict) return [];
  const suggestions = dict.suggest(word);
  // Deduplicate and cap at 5
  return [...new Set(suggestions)].slice(0, 5);
}

/**
 * Add a word to the personal dictionary (both languages).
 */
function addToDictionary(word: string): void {
  if (spellState.enDict) spellState.enDict.addWord(word);
  if (spellState.frDict) spellState.frDict.addWord(word);
}

/**
 * Remove a word from the personal dictionary.
 */
function removeFromDictionary(word: string): void {
  if (spellState.enDict) spellState.enDict.removeWord(word);
  if (spellState.frDict) spellState.frDict.removeWord(word);
}

/**
 * Load and sanitize the personal dictionary from storage.
 */
export async function loadPersonalDictionary(): Promise<string[]> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage.local) return [];
  try {
    const result = await chromeApi.storage.local.get(PERSONAL_DICTIONARY_KEY);
    return sanitizePersonalDictionary(result[PERSONAL_DICTIONARY_KEY]);
  } catch {
    return [];
  }
}

/**
 * Save personal dictionary to storage.
 */
async function savePersonalDictionary(words: string[]): Promise<void> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage.local) return;
  await chromeApi.storage.local.set({ [PERSONAL_DICTIONARY_KEY]: words });
}

/**
 * Handle SPELL_CHECK request.
 */
export async function handleSpellCheck(
  request: SpellCheckRequest,
): Promise<ExtensionResponse<SpellCheckResponseData> | LiveSpellingErrorEnvelope> {
  // Ensure checker is initialized
  if (spellState.status !== 'ready') {
    try {
      await initializeChecker();
    } catch {
      return {
        ok: false,
        error: {
          code: 'CHECKER_UNAVAILABLE',
          message: spellState.error || 'Spell checker failed to load',
          retryable: true,
        },
      };
    }
  }

  if (spellState.status !== 'ready') {
    return {
      ok: false,
      error: {
        code: 'CHECKER_UNAVAILABLE',
        message: spellState.error || 'Spell checker not ready',
        retryable: true,
      },
    };
  }

  const { fieldKey, text, caretOffset, defaultLanguage } = request;

  // Split into paragraphs
  const paragraphs = splitParagraphs(text);

  // Process each paragraph
  const results: SpellParagraphResult[] = [];
  let enCount = 0;
  let frCount = 0;

  const personalDict = await loadPersonalDictionary();
  const personalDictSet = new Set(personalDict.map((word) => normalizeDictionaryKey(word)));

  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    if (para === undefined) break;
    const paragraphId = `p${String(i)}`;

    // Try cache first
    const cached = paragraphCache.get(fieldKey, paragraphId, para.text, 'unknown');
    if (cached) {
      results.push(cached);
      if (cached.language === 'en') enCount++;
      else if (cached.language === 'fr') frCount++;
      continue;
    }

    // Detect paragraph language
    const langResult = detectParagraphLanguage(para.text);

    // Resolve effective language
    const dominantSoFar = computeDominantLanguage(
      results.map((r) => ({
        language: r.language,
        scores: { en: 0, fr: 0 },
        charSignals: { en: 0, fr: 0 },
      })),
    );

    const effectiveLang = resolveParagraphLanguage(langResult, dominantSoFar, defaultLanguage);

    // Tokenize
    // Session ignored words would be passed from content script, but we don't have them here
    // Content script filters them after receiving results
    const tokens = tokenize(para.text, caretOffset, personalDictSet, new Set());

    // Check each token - only if we have a valid language
    const checkedWords: SpellCheckedWord[] = [];
    if (effectiveLang !== 'unknown') {
      for (const token of tokens) {
        if (token.excludeReason) continue; // Skip excluded tokens

        const isCorrect = checkWord(token.normalized, effectiveLang);
        if (!isCorrect) {
          checkedWords.push({
            start: para.start + token.start,
            end: para.start + token.end,
            word: token.text,
            normalized: token.normalized,
            language: effectiveLang,
          });
        }
      }
    }

    const paragraphResult: SpellParagraphResult = {
      id: paragraphId,
      start: para.start,
      end: para.end,
      language: effectiveLang === 'unknown' ? 'unknown' : effectiveLang,
      words: checkedWords,
    };

    // Cache result
    paragraphCache.set(fieldKey, paragraphId, para.text, langResult.language, paragraphResult);
    results.push(paragraphResult);

    if (effectiveLang === 'en') enCount++;
    else if (effectiveLang === 'fr') frCount++;
  }

  // Compute dominant language for the field
  const dominantLanguage = enCount > frCount ? 'en' : frCount > enCount ? 'fr' : 'unknown';

  return {
    ok: true,
    data: {
      requestId: request.requestId,
      fieldKey,
      available: true,
      dominantLanguage,
      paragraphs: results,
    },
  };
}

/**
 * Handle SPELL_SUGGEST request.
 */
export async function handleSpellSuggest(
  request: SpellSuggestRequest,
): Promise<ExtensionResponse<SpellSuggestResponseData> | LiveSpellingErrorEnvelope> {
  if (spellState.status !== 'ready') {
    try {
      await initializeChecker();
    } catch {
      return {
        ok: false,
        error: {
          code: 'CHECKER_UNAVAILABLE',
          message: spellState.error || 'Spell checker failed to load',
          retryable: true,
        },
      };
    }
  }

  if (spellState.status !== 'ready') {
    return {
      ok: false,
      error: {
        code: 'CHECKER_UNAVAILABLE',
        message: spellState.error || 'Spell checker not ready',
        retryable: true,
      },
    };
  }

  const suggestions = getSuggestions(request.word, request.language);

  return {
    ok: true,
    data: {
      requestId: request.requestId,
      word: request.word,
      suggestions,
    },
  };
}

/**
 * Handle SPELL_RESET request.
 */
export function handleSpellReset(
  request: SpellResetRequest,
): Promise<ExtensionResponse<SpellResetResponseData> | LiveSpellingErrorEnvelope> {
  paragraphCache.clearField(request.fieldKey);
  return Promise.resolve({ ok: true, data: { cleared: true } });
}

/**
 * Handle GET_DICTIONARY request.
 */
export async function handleGetDictionary(
  _request: GetDictionaryRequest,
): Promise<ExtensionResponse<DictionaryResponse> | LiveSpellingErrorEnvelope> {
  const words = await loadPersonalDictionary();
  return { ok: true, data: { words } };
}

/**
 * Handle ADD_DICTIONARY_WORD request.
 */
export async function handleAddDictionaryWord(
  request: AddDictionaryWordRequest,
): Promise<ExtensionResponse<DictionaryResponse> | LiveSpellingErrorEnvelope> {
  const word = normalizeDictionaryWord(request.word);
  if (word === null) {
    return {
      ok: false,
      error: {
        code: 'INVALID_WORD',
        message: `Word must be 1-${String(MAX_DICTIONARY_WORD_LENGTH)} characters and contain at least one letter`,
        retryable: false,
      },
    };
  }

  const words = await loadPersonalDictionary();
  const key = normalizeDictionaryKey(word);
  if (!words.some((entry) => normalizeDictionaryKey(entry) === key)) {
    if (words.length >= MAX_DICTIONARY_ENTRIES) {
      return {
        ok: false,
        error: {
          code: 'DICTIONARY_FULL',
          message: 'The personal dictionary is full.',
          retryable: false,
        },
      };
    }
    words.push(word);
    addToDictionary(key);
    await savePersonalDictionary(words);
    paragraphCache.bumpDictionaryRevision();
  }

  return { ok: true, data: { words } };
}

/**
 * Handle REMOVE_DICTIONARY_WORD request.
 */
export async function handleRemoveDictionaryWord(
  request: RemoveDictionaryWordRequest,
): Promise<ExtensionResponse<DictionaryResponse> | LiveSpellingErrorEnvelope> {
  const word = normalizeDictionaryKey(request.word.trim());
  let words = await loadPersonalDictionary();
  const initialLength = words.length;
  words = words.filter((entry) => normalizeDictionaryKey(entry) !== word);

  if (words.length < initialLength) {
    removeFromDictionary(word);
    await savePersonalDictionary(words);
    paragraphCache.bumpDictionaryRevision();
  }

  return { ok: true, data: { words } };
}

/**
 * Create the spell message handler for the service worker.
 */
export function createSpellHandler() {
  return {
    handleSpellCheck,
    handleSpellSuggest,
    handleSpellReset,
    handleGetDictionary,
    handleAddDictionaryWord,
    handleRemoveDictionaryWord,
    getCheckerStatus: () => ({ status: spellState.status, error: spellState.error }),
  };
}

// Re-export request types for use in service-worker.ts
export type {
  SpellCheckRequest,
  SpellSuggestRequest,
  SpellResetRequest,
  GetDictionaryRequest,
  AddDictionaryWordRequest,
  RemoveDictionaryWordRequest,
} from '../shared/spell/types.ts';
