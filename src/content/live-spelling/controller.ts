/**
 * Live spelling controller - manages the spell checking lifecycle for a field.
 */

import { getChromeApi } from '../../shared/storage.ts';
import type { ExtensionSettings } from '../../shared/types.ts';
import type { EditableFieldElement } from '../field-detector.ts';
import { isDomainExcluded } from '../field-detector.ts';
import { readFieldText } from '../field-text.ts';
import { captureSelection } from '../cursor-manager.ts';
import { nextRequestId } from '../../shared/request-id.ts';
import { buildDictionaryKeySet, sanitizePersonalDictionary } from '../../shared/dictionary.ts';
import { paragraphCache } from '../../shared/spell/paragraph-cache.ts';
import type {
  SpellParagraphResult,
  SpellingDetectedLanguage,
  SpellingFallbackLanguage,
} from '../../shared/spell/types.ts';
import { hitTestWordRanges } from '../../shared/spell/word-range.ts';
import { InputRenderer } from './renderer-input.ts';
import { ContentEditableRenderer } from './renderer-ce.ts';
import { CorrectionMenu } from './menu.ts';
import { applyCorrection } from './replacement.ts';

/**
 * Active field session state.
 */
interface FieldSession {
  fieldKey: string;
  element: EditableFieldElement;
  textSnapshot: string;
  caretOffset: number;
  dominantLanguage: SpellingDetectedLanguage;
  fallbackLanguage: SpellingFallbackLanguage;
  requestId: number;
  spans: UnderlineSpan[];
  renderer: InputRenderer | ContentEditableRenderer | null;
}

/**
 * Underline span with rects for hit-testing.
 */
export interface UnderlineSpan {
  start: number;
  end: number;
  word: string;
  language: 'en' | 'fr';
  rects: DOMRectReadOnly[];
}

interface ControllerConfig {
  settings: ExtensionSettings;
  hostname: string;
  dictionary?: readonly string[];
}

export class LiveSpellingController {
  private config: ControllerConfig;
  currentSession: FieldSession | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionIgnoredWords = new Set<string>();
  private menu: CorrectionMenu | null = null;
  enabled = true;
  checkerAvailable = true;
  private noticeShown = false;
  private personalDictionary = new Set<string>();

  constructor(config: ControllerConfig) {
    this.config = config;
    this.personalDictionary = buildDictionaryKeySet(
      sanitizePersonalDictionary(config.dictionary ?? []),
    );
    this.updateEnabledState();
  }

  /**
   * Replace the personal dictionary and recheck the active field so a newly
   * added word loses its underline without a reload.
   */
  updateDictionary(words: readonly string[]): void {
    this.personalDictionary = buildDictionaryKeySet(sanitizePersonalDictionary(words));
    if (this.enabled && this.currentSession) {
      this.clearRenderedUnderlines();
      this.scheduleCheck(this.currentSession.element);
    }
  }

  /**
   * Update the effective enabled state based on all toggles.
   */
  private updateEnabledState(): void {
    const { settings, hostname } = this.config;
    this.enabled =
      settings.enabled &&
      settings.liveSpellingEnabled &&
      (settings.liveSpellingSiteOverrides[hostname] ?? true) &&
      !isDomainExcluded(hostname, settings.excludedDomains);
  }

  /**
   * Update configuration from storage changes.
   */
  updateConfig(settings: ExtensionSettings): void {
    this.config.settings = settings;
    const wasEnabled = this.enabled;
    this.updateEnabledState();

    if (wasEnabled && !this.enabled) {
      this.disable();
    } else if (!wasEnabled && this.enabled) {
      // Re-enable: if we have a current field, schedule a check
      if (this.currentSession) {
        this.scheduleCheck(this.currentSession.element);
      }
    }
  }

  /**
   * Set enabled state directly (for testing).
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.disable();
    }
  }

  /**
   * Handle focus entering an eligible field.
   */
  onFocusIn(element: EditableFieldElement): void {
    if (!this.enabled || !this.checkerAvailable) return;

    // Close any open menu
    this.closeMenu();

    // Clear previous session
    this.clearSession();

    // Create new session
    const fieldKey = `field-${String(nextRequestId())}`;
    const text = readFieldText(element);
    const selection = captureSelection(element);
    const caretOffset = selection ? selection.end : text.length;

    // Live spelling only supports English and French; map defaultLanguage to valid fallback
    const defaultLang = this.config.settings.defaultLanguage;
    const fallbackLanguage: 'en' | 'fr' | 'auto' =
      defaultLang === 'en' || defaultLang === 'fr' ? defaultLang : 'auto';

    this.currentSession = {
      fieldKey,
      element,
      textSnapshot: text,
      caretOffset,
      dominantLanguage: 'unknown',
      fallbackLanguage,
      requestId: 0,
      spans: [],
      renderer: null,
    };

    // Create appropriate renderer
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      this.currentSession.renderer = new InputRenderer(element);
    } else {
      this.currentSession.renderer = new ContentEditableRenderer(element);
    }

    // Schedule initial check
    this.scheduleCheck(element);
  }

  /**
   * Handle focus leaving a field or field becoming ineligible.
   */
  onFocusOut(): void {
    this.clearSession();
    this.closeMenu();
  }

  /**
   * Handle input or selection change in the active field.
   */
  onInput(element: EditableFieldElement): void {
    if (!this.currentSession || this.currentSession.element !== element) return;
    if (!this.enabled || !this.checkerAvailable) return;

    // Clear rendered underlines immediately
    this.clearRenderedUnderlines();

    // Close menu if open
    this.closeMenu();

    // Update text snapshot and caret
    const text = readFieldText(element);
    const selection = captureSelection(element);
    const caretOffset = selection ? selection.end : text.length;

    this.currentSession.textSnapshot = text;
    this.currentSession.caretOffset = caretOffset;

    // Restart debounce timer
    this.scheduleCheck(element);
  }

  /**
   * Schedule a spell check after the debounce period.
   */
  private scheduleCheck(element: EditableFieldElement): void {
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
    }

    this.checkTimer = setTimeout(() => {
      void this.performCheck(element);
    }, 800); // SPELL_DEBOUNCE_MS
  }

  /**
   * Perform the actual spell check by sending SPELL_CHECK to background.
   */
  private async performCheck(element: EditableFieldElement): Promise<void> {
    if (!this.currentSession || this.currentSession.element !== element) return;
    if (!this.enabled || !this.checkerAvailable) return;

    const { fieldKey, textSnapshot, caretOffset, fallbackLanguage } = this.currentSession;

    // Increment request ID for stale response detection
    this.currentSession.requestId++;
    const requestId = this.currentSession.requestId;

    const chromeApi = getChromeApi();
    if (!chromeApi) return;

    try {
      const response: unknown = await chromeApi.runtime.sendMessage({
        type: 'SPELL_CHECK',
        requestId,
        fieldKey,
        text: textSnapshot,
        caretOffset,
        defaultLanguage: fallbackLanguage,
      });

      const result = response as {
        ok: boolean;
        error?: { message?: string };
        data: {
          requestId: number;
          fieldKey: string;
          available: boolean;
          dominantLanguage: SpellingDetectedLanguage;
          paragraphs: SpellParagraphResult[];
          error?: string;
        };
      };

      if (!result.ok) {
        this.handleCheckerUnavailable(result.error?.message);
        return;
      }

      this.handleCheckResponse(result.data);
    } catch {
      // Ignore messaging errors
    }
  }

  /**
   * Handle successful spell check response.
   */
  private handleCheckResponse(data: {
    requestId: number;
    fieldKey: string;
    available: boolean;
    dominantLanguage: SpellingDetectedLanguage;
    paragraphs: SpellParagraphResult[];
    error?: string;
  }): void {
    if (!this.currentSession || this.currentSession.fieldKey !== data.fieldKey) return;

    if (!data.available) {
      this.handleCheckerUnavailable(data.error);
      return;
    }

    this.checkerAvailable = true;
    this.noticeShown = false;

    this.currentSession.dominantLanguage = data.dominantLanguage;

    // Build spans from paragraphs, filtering session-ignored and dictionary words
    const personalDict = this.getPersonalDictionary();
    const spans: UnderlineSpan[] = [];

    for (const para of data.paragraphs) {
      if (para.language === 'unknown') continue;

      for (const word of para.words) {
        if (this.sessionIgnoredWords.has(word.normalized)) continue;
        if (personalDict.has(word.normalized)) continue;

        spans.push({
          start: word.start,
          end: word.end,
          word: word.word,
          language: word.language,
          rects: [], // Will be filled by renderer
        });
      }
    }

    this.currentSession.spans = spans;

    // Render underlines
    if (this.currentSession.renderer) {
      const rects = this.currentSession.renderer.render(spans);
      // Update spans with rects for hit-testing
      spans.forEach((span, i) => {
        if (i < rects.length) span.rects = rects[i] as DOMRectReadOnly[];
      });
    }
  }

  /**
   * Handle checker unavailable.
   */
  private handleCheckerUnavailable(error?: string): void {
    this.checkerAvailable = false;
    this.clearRenderedUnderlines();

    if (!this.noticeShown) {
      this.showNotice(error || 'Spell checker unavailable');
      this.noticeShown = true;
    }
  }

  /**
   * Show a subtle notice in the renderer.
   */
  private showNotice(message: string): void {
    if (this.currentSession?.renderer) {
      this.currentSession.renderer.showNotice(message);
    }
  }

  /**
   * Handle SPELL_SUGGEST response from background.
   */
  handleSuggestResponse(data: { requestId: number; word: string; suggestions: string[] }): void {
    if (this.menu && this.menu.isOpenForWord(data.word)) {
      this.menu.setSuggestions(data.suggestions);
    }
  }

  /**
   * Get personal dictionary as a Set for fast lookup.
   */
  private getPersonalDictionary(): Set<string> {
    return this.personalDictionary;
  }

  /**
   * Clear the current session and renderers.
   */
  private clearSession(): void {
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = null;
    }

    if (this.currentSession?.renderer) {
      this.currentSession.renderer.destroy();
    }

    // Clear paragraph cache for this field
    if (this.currentSession) {
      const chromeApi = getChromeApi();
      if (chromeApi?.runtime.sendMessage) {
        chromeApi.runtime
          .sendMessage({
            type: 'SPELL_RESET',
            fieldKey: this.currentSession.fieldKey,
          })
          .catch(() => {});
      }
      paragraphCache.clearField(this.currentSession.fieldKey);
    }

    this.currentSession = null;
  }

  /**
   * Clear rendered underlines without destroying session.
   */
  private clearRenderedUnderlines(): void {
    if (this.currentSession?.renderer) {
      this.currentSession.renderer.clear();
    }
    if (this.currentSession) {
      this.currentSession.spans = [];
    }
  }

  /**
   * Open the correction menu for a word at the given pointer position.
   */
  openMenu(clientX: number, clientY: number): boolean {
    if (!this.currentSession || !this.enabled || !this.checkerAvailable) return false;

    const hit = hitTestWordRanges(clientX, clientY, this.currentSession.spans);
    if (!hit) return false;

    // Found an underlined word - open menu
    this.closeMenu();

    const state = {
      fieldKey: this.currentSession.fieldKey,
      word: hit.word,
      start: hit.start,
      end: hit.end,
      language: hit.language,
      textSnapshot: this.currentSession.textSnapshot,
      caretOffset: this.currentSession.caretOffset,
      anchorRect: hit.rects[0] ?? new DOMRect(clientX, clientY, 1, 1),
      suggestions: [],
      status: 'open' as const,
    };
    const callbacks = {
      onSuggestionClick: (suggestion: string) => {
        this.applySuggestion(suggestion);
      },
      onIgnore: () => {
        this.ignoreWord(hit.word);
      },
      onAddToDictionary: async () => {
        await this.addToDictionary(hit.word);
      },
      onClose: () => {
        this.menu = null;
        // Restore focus to field
        this.currentSession?.element.focus();
      },
    };
    this.menu = new CorrectionMenu(state, callbacks);

    this.menu.open();
    return true;
  }

  /**
   * Apply a suggestion correction.
   */
  private applySuggestion(suggestion: string): void {
    if (!this.currentSession || !this.menu) return;

    const { element, textSnapshot } = this.currentSession;
    const { start, end } = this.menu.getRange();

    const success = applyCorrection(element, start, end, suggestion, textSnapshot);
    if (success) {
      this.closeMenu();
      this.clearRenderedUnderlines();
      // Schedule recheck after correction
      this.scheduleCheck(element);
    }
  }

  /**
   * Ignore a word for the current session.
   */
  private ignoreWord(word: string): void {
    const normalized = word.toLowerCase();
    this.sessionIgnoredWords.add(normalized);
    this.closeMenu();
    this.clearRenderedUnderlines();
    if (this.currentSession) {
      this.scheduleCheck(this.currentSession.element);
    }
  }

  /**
   * Add a word to the personal dictionary.
   */
  private async addToDictionary(word: string): Promise<void> {
    const chromeApi = getChromeApi();
    if (!chromeApi?.runtime.sendMessage) return;

    try {
      await chromeApi.runtime.sendMessage({
        type: 'ADD_DICTIONARY_WORD',
        word,
      });
      // Also add to session ignore for immediate effect
      this.sessionIgnoredWords.add(word.toLowerCase());
      this.closeMenu();
      this.clearRenderedUnderlines();
      if (this.currentSession) {
        this.scheduleCheck(this.currentSession.element);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Close the correction menu if open.
   */
  private closeMenu(): void {
    if (this.menu) {
      this.menu.close();
      this.menu = null;
    }
  }

  /**
   * Disable live spelling completely.
   */
  private disable(): void {
    this.clearSession();
    this.closeMenu();
    this.sessionIgnoredWords.clear();
    this.noticeShown = false;
  }

  /**
   * Clean up all resources.
   */
  destroy(): void {
    this.disable();
  }
}
