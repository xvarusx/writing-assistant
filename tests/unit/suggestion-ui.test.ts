// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { SuggestionUI } from '../../src/content/suggestion-ui.tsx';
import type { PendingSuggestion } from '../../src/content/correction-engine.ts';
import type { EditableFieldElement } from '../../src/content/field-detector.ts';
import type { TransformAction } from '../../src/shared/types.ts';

/**
 * Mock prefers-reduced-motion to return true for instant animations in tests.
 */
const mockMatchMedia = vi.fn((query: string) => ({
  matches: query === '(prefers-reduced-motion: reduce)',
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

beforeEach(() => {
  vi.stubGlobal('matchMedia', mockMatchMedia);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * The panel renders into a closed shadow root. Tests opt into the same
 * test-only escape hatch Storybook uses; production never sets this flag.
 */
const getShadow = (): ShadowRoot => {
  const root = (window.__LW_SHADOW_ROOTS__ ?? []).at(-1);
  if (!root) {
    throw new Error('No exposed shadow root');
  }
  return root;
};

const findButton = (label: string): HTMLButtonElement | undefined =>
  Array.from(getShadow().querySelectorAll('button')).find((button) =>
    button.textContent.includes(label),
  );

const findButtons = (label: string): HTMLButtonElement[] =>
  Array.from(getShadow().querySelectorAll('button')).filter(
    (button) => button.textContent === label,
  );

const findByAriaLabel = (label: string): HTMLButtonElement[] =>
  Array.from(getShadow().querySelectorAll(`button[aria-label="${label}"]`));

const getContainer = (): HTMLElement => {
  const container = getShadow().querySelector<HTMLElement>('.lwa-container');
  if (!container) {
    throw new Error('No .lwa-container');
  }
  return container;
};

/**
 * Wait for the quick actions menu to be visible in the shadow DOM.
 * The menu now has an animation phase, so we need to wait for it to become visible.
 */
const waitForMenu = async (selector = '[data-slot="quick-actions-menu"]'): Promise<HTMLElement | null> => {
  const startTime = Date.now();
  const timeout = 1000;
  while (Date.now() - startTime < timeout) {
    const menu = getShadow().querySelector<HTMLElement>(selector);
    if (menu && menu.offsetParent !== null) {
      return menu;
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  return getShadow().querySelector<HTMLElement>(selector);
};

const completedSuggestions = {
  translation: {
    originalText: 'Hello world',
    translatedText: 'Bonjour le monde',
    sourceLanguage: 'en' as const,
    targetLanguage: 'fr' as const,
  },
  improvement: {
    originalText: 'Hello world',
    improvedText: 'Hello, world!',
    language: 'en' as const,
  },
};

describe('SuggestionUI (Shadow DOM component)', () => {
  let textarea: HTMLTextAreaElement;
  let onAccept: Mock<(element: EditableFieldElement) => void>;
  let onReject: Mock<(element: EditableFieldElement) => void>;
  let onRetry: Mock<(element: EditableFieldElement) => void>;
  let onUndo: Mock<(element: EditableFieldElement) => void>;
  let onTransform: Mock<(element: EditableFieldElement, action: TransformAction) => void>;
  let onAcceptTransformation: Mock<
    (element: EditableFieldElement, orig: string, trans: string) => void
  >;
  let ui: SuggestionUI;

  beforeEach(() => {
    window.__LW_EXPOSE_SHADOW__ = true;
    window.__LW_SHADOW_ROOTS__ = [];
    document.body.innerHTML = '';
    textarea = document.createElement('textarea');
    textarea.value = 'Hello world with typos';
    document.body.appendChild(textarea);

    onAccept = vi.fn<(element: EditableFieldElement) => void>();
    onReject = vi.fn<(element: EditableFieldElement) => void>();
    onRetry = vi.fn<(element: EditableFieldElement) => void>();
    onUndo = vi.fn<(element: EditableFieldElement) => void>();
    onTransform = vi.fn();
    onAcceptTransformation = vi.fn();

    ui = new SuggestionUI({
      onAccept,
      onReject,
      onRetry,
      onUndo,
      onTransform,
      onAcceptTransformation,
    });
  });

  afterEach(() => {
    ui.destroy();
  });

  it('mounts inside a closed Shadow DOM container and does not leak styles', () => {
    ui.showLoading(textarea);

    const host = document.querySelector('.local-writing-assistant-host');
    expect(host).not.toBeNull();
    // Closed root: host-page scripts (and CSS) cannot reach the panel.
    expect(host?.shadowRoot).toBeNull();
    expect(getShadow().querySelector('[data-local-writer-styles]')).not.toBeNull();

    expect(getContainer().style.display).toBe('block');
  });

  it('renders loading state with spinner', () => {
    ui.showLoading(textarea);

    expect(getShadow().textContent).toContain('Checking...');
    expect(getShadow().querySelector('svg.animate-spin')).not.toBeNull();
  });

  it('renders error state and triggers retry callback', () => {
    ui.showError(textarea, {
      code: 'ORIGIN_FORBIDDEN',
      message: 'CORS forbidden',
      retryable: true,
    });

    expect(getShadow().textContent).toContain('CORS 403');

    const retryButton = findButton('Retry');
    expect(retryButton).toBeDefined();
    retryButton?.click();

    expect(onRetry).toHaveBeenCalledWith(textarea);
  });

  it('displays suggestion diff, handles Accept and Reject, and dismisses on Escape', () => {
    const suggestion: PendingSuggestion = {
      requestId: 1,
      originalText: 'They is here',
      correctedText: 'They are here',
      model: 'qwen3:4b',
      createdAt: Date.now(),
    };

    ui.showSuggestion(textarea, suggestion);

    const original = getShadow().querySelector('[data-slot="suggestion-original"]');
    const corrected = getShadow().querySelector('[data-slot="suggestion-corrected"]');

    expect(original?.textContent).toBe('They is here');
    expect(corrected?.textContent).toBe('They are here');

    const acceptButton = findButton('Accept');
    expect(acceptButton?.textContent).toBe('Accept');
    acceptButton?.click();

    expect(onAccept).toHaveBeenCalledWith(textarea);

    // Test Escape dismissal
    ui.showSuggestion(textarea, suggestion);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onReject).toHaveBeenCalledWith(textarea);

    expect(getContainer().style.display).toBe('none');
  });

  it('prevents default on mousedown inside container to never steal focus', () => {
    ui.showLoading(textarea);

    const mousedownEvent = new MouseEvent('mousedown', { cancelable: true });
    getContainer().dispatchEvent(mousedownEvent);

    expect(mousedownEvent.defaultPrevented).toBe(true);
  });

  it('renders rewrite menu and triggers transformation action', () => {
    ui.showSuggestion(textarea, {
      requestId: 2,
      originalText: 'Draft',
      correctedText: 'Draft',
      model: 'qwen3:4b',
      createdAt: Date.now(),
    });

    const rewriteButton = findButton('Rewrite');
    expect(rewriteButton).toBeDefined();
    rewriteButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const menu = getShadow().querySelector('[role="menu"]');
    expect(menu).not.toBeNull();

    const formalItem = Array.from(menu?.querySelectorAll('[role="menuitem"]') ?? []).find((item) =>
      item.textContent.includes('Formal'),
    );
    expect(formalItem).toBeDefined();
    formalItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onTransform).toHaveBeenCalledWith(textarea, 'make_formal');
  });

  it('renders transformation preview and applies with callback', () => {
    ui.showTransformation(textarea, 'hey guys', 'Dear colleagues,', 'make_formal');

    expect(getShadow().textContent).toContain('make formal');
    expect(getShadow().textContent).toContain('hey guys');
    expect(getShadow().textContent).toContain('Dear colleagues,');

    findButton('Apply')?.click();

    expect(onAcceptTransformation).toHaveBeenCalledWith(textarea, 'hey guys', 'Dear colleagues,');
  });
});

describe('SuggestionUI dual suggestions panel (icon feature)', () => {
  let textarea: HTMLTextAreaElement;
  let ui: SuggestionUI;
  let onReplaceTranslation: Mock<
    (el: EditableFieldElement, text: string, original: string) => boolean
  >;
  let onCopyTranslation: Mock<(text: string) => void>;
  let onRegenerateTranslation: Mock<(el: EditableFieldElement) => void>;
  let onReplaceImprovement: Mock<
    (el: EditableFieldElement, text: string, original: string) => boolean
  >;
  let onCopyImprovement: Mock<(text: string) => void>;
  let onRegenerateImprovement: Mock<(el: EditableFieldElement) => void>;
  let onTransform: Mock<(el: EditableFieldElement, action: TransformAction) => void>;
  let onDismiss: Mock<(el: EditableFieldElement) => void>;
  let onRetrySuggestions: Mock<(el: EditableFieldElement) => void>;
  let onFixSpelling: Mock<(el: EditableFieldElement) => void>;
  let onDraftEmail: Mock<(el: EditableFieldElement) => void>;

  beforeEach(() => {
    window.__LW_EXPOSE_SHADOW__ = true;
    window.__LW_SHADOW_ROOTS__ = [];
    document.body.innerHTML = '';
    textarea = document.createElement('textarea');
    textarea.value = 'Hello world';
    document.body.appendChild(textarea);

    onReplaceTranslation = vi.fn();
    onReplaceTranslation.mockReturnValue(true);
    onCopyTranslation = vi.fn();
    onRegenerateTranslation = vi.fn();
    onReplaceImprovement = vi.fn();
    onReplaceImprovement.mockReturnValue(true);
    onCopyImprovement = vi.fn();
    onRegenerateImprovement = vi.fn();
    onTransform = vi.fn();
    onDismiss = vi.fn();
    onRetrySuggestions = vi.fn();
    onFixSpelling = vi.fn();
    onDraftEmail = vi.fn();

    ui = new SuggestionUI({
      onAccept: vi.fn(),
      onReject: vi.fn(),
      onTransform,
      onReplaceTranslation,
      onCopyTranslation,
      onRegenerateTranslation,
      onReplaceImprovement,
      onCopyImprovement,
      onRegenerateImprovement,
      onDismiss,
      onRetrySuggestions,
      onFixSpelling,
      onDraftEmail,
    });
  });

  afterEach(() => {
    ui.destroy();
  });

  it('renders both suggestion sections with per-suggestion actions', () => {
    ui.showSuggestions(textarea, completedSuggestions);

    const text = getShadow().textContent;
    expect(text).toContain('English → French');
    expect(text).toContain('Bonjour le monde');
    expect(text).toContain('Improved (English)');
    expect(text).toContain('Hello, world!');

    // Two Replace / Copy / Regenerate triples (one per suggestion)
    expect(findButtons('Replace')).toHaveLength(2);
    expect(findButtons('Copy')).toHaveLength(2);
    expect(findByAriaLabel('Regenerate')).toHaveLength(2);
  });

  it('fires Replace/Copy/Regenerate callbacks for each suggestion', () => {
    ui.showSuggestions(textarea, completedSuggestions);
    findButtons('Replace')[0]?.click();
    expect(onReplaceTranslation).toHaveBeenCalledWith(textarea, 'Bonjour le monde', 'Hello world');

    ui.showSuggestions(textarea, completedSuggestions);
    findButtons('Copy')[1]?.click();
    expect(onCopyImprovement).toHaveBeenCalledWith('Hello, world!');

    ui.showSuggestions(textarea, completedSuggestions);
    findByAriaLabel('Regenerate')[0]?.click();
    expect(onRegenerateTranslation).toHaveBeenCalledWith(textarea);
  });

  it('renders progressively: one suggestion can complete while the other loads', () => {
    ui.showTranslationLoading(textarea);
    ui.showImprovementLoading(textarea);
    // Both sections show a loading skeleton while they generate
    expect(getShadow().querySelectorAll('[aria-label="Generating suggestion"]')).toHaveLength(2);

    ui.showTranslation(textarea, {
      originalText: 'Hello world',
      translatedText: 'Bonjour le monde',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
    });
    expect(getShadow().textContent).toContain('Bonjour le monde');
    expect(getShadow().textContent).toContain('Improving…');
  });

  it('opens the quick actions menu with only Custom prompt enabled on an empty field', async () => {
    textarea.value = '';
    ui.showEmpty(textarea);
    await waitForMenu();

    const text = getShadow().textContent;
    expect(text).toContain('Summarize');
    expect(text).toContain('Custom prompt');
    expect(text).not.toContain('Type something first');

    for (const id of ['summarize', 'explain', 'translate', 'rewrite']) {
      expect(
        getShadow().querySelector(`[data-action="${id}"]`)?.getAttribute('aria-disabled'),
      ).toBe('true');
    }
    expect(
      getShadow().querySelector('[data-action="custom_prompt"]')?.getAttribute('aria-disabled'),
    ).toBeNull();
  });

  it('enables every quick action when the field has text', async () => {
    ui.showMenu(textarea);
    await waitForMenu();

    for (const id of ['summarize', 'explain', 'translate', 'rewrite', 'custom_prompt']) {
      expect(
        getShadow().querySelector(`[data-action="${id}"]`)?.getAttribute('aria-disabled'),
      ).toBeNull();
    }
  });

  it('shows length-limit notice for oversized text', () => {
    ui.showLengthLimit(textarea);
    expect(getShadow().textContent).toContain('too long');
  });

  it('exposes More actions with manual transforms wired to onTransform', () => {
    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'hi',
        translatedText: 'salut',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: { originalText: 'hi', improvedText: 'Hi there', language: 'en' },
    });

    const moreToggle = findButton('More actions');
    expect(moreToggle).toBeDefined();
    moreToggle?.click();

    const formalButton = findButton('Make formal');
    expect(formalButton).toBeDefined();
    formalButton?.click();
    expect(onTransform).toHaveBeenCalledWith(textarea, 'make_formal');
  });

  it('close button and Escape dismiss the panel and notify onDismiss', () => {
    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'hi',
        translatedText: 'salut',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: { originalText: 'hi', improvedText: 'Hi there', language: 'en' },
    });

    const closeButton = getShadow().querySelector<HTMLButtonElement>(
      'button[aria-label="Close suggestions"]',
    );
    expect(closeButton).not.toBeNull();
    closeButton?.click();
    expect(onDismiss).toHaveBeenCalledWith(textarea);
    expect(ui.isOpen()).toBe(false);

    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'hi',
        translatedText: 'salut',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: { originalText: 'hi', improvedText: 'Hi there', language: 'en' },
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
    expect(ui.isOpen()).toBe(false);
  });

  it('error state Retry uses onRetrySuggestions when provided', () => {
    ui.showSuggestionsLoading(textarea, { translation: true, improvement: true });
    ui.showError(textarea, {
      code: 'CONNECTION_FAILED',
      message: 'Cannot reach local Ollama on 127.0.0.1:11434',
      retryable: true,
    });

    expect(getShadow().textContent).toContain('Ollama');

    findButton('Retry')?.click();
    expect(onRetrySuggestions).toHaveBeenCalledWith(textarea);
  });

  it('renders one loading section per suggestion when the panel opens', () => {
    ui.showSuggestionsLoading(textarea, { translation: true, improvement: true });

    const text = getShadow().textContent;
    expect(text).toContain('Translating');
    expect(text).toContain('Improving');
    expect(text).not.toContain('Checking');
    expect(getShadow().querySelectorAll('[aria-label="Generating suggestion"]')).toHaveLength(2);
  });

  it('shows actionable ollama serve guidance for connection failures', () => {
    ui.showError(textarea, {
      code: 'CONNECTION_FAILED',
      message: 'Cannot reach local Ollama on 127.0.0.1:11434',
      retryable: true,
    });

    expect(getShadow().textContent).toContain('ollama serve');
  });

  it('exposes fix spelling and draft email under More actions', () => {
    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'hi',
        translatedText: 'salut',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: { originalText: 'hi', improvedText: 'Hi there', language: 'en' },
    });

    findButton('More actions')?.click();
    findButton('Fix spelling')?.click();
    expect(onFixSpelling).toHaveBeenCalledWith(textarea);

    findButton('Draft email')?.click();
    expect(onDraftEmail).toHaveBeenCalledWith(textarea);
  });

  it('discards a stale suggestion when the field changed after generation', () => {
    onReplaceTranslation.mockReturnValue(false);
    ui.showSuggestions(textarea, completedSuggestions);

    findButton('Replace')?.click();

    expect(onReplaceTranslation).toHaveBeenCalledWith(textarea, 'Bonjour le monde', 'Hello world');
    expect(getShadow().textContent).toContain('text changed');
  });

  it('renders one accessible language error card with close button and selector', () => {
    ui.showError(textarea, {
      code: 'INVALID_INPUT',
      message:
        "Couldn't detect the language. Try typing a longer sentence or choose a language manually.",
      retryable: true,
    });

    const cards = getShadow().querySelectorAll('[data-slot="error-card"]');
    expect(cards).toHaveLength(1);
    expect(cards[0]?.getAttribute('role')).toBe('alert');
    expect(getShadow().querySelectorAll('[data-slot="error-arrow"]')).toHaveLength(1);

    const text = getShadow().textContent;
    expect(text).toContain('Language not detected');
    expect(text).toContain("Couldn't detect the language");
    expect(text).toContain('choose a language manually');
    expect(text).not.toContain('Assistant error');

    const closeButton = getShadow().querySelector<HTMLButtonElement>('button[aria-label="Close"]');
    expect(closeButton).not.toBeNull();
    expect(ui.isOpen()).toBe(true);

    const select = getShadow().querySelector<HTMLSelectElement>('#lwa-error-language');
    expect(select).not.toBeNull();
    expect(Array.from(select?.options ?? []).map((option) => option.value)).toEqual([
      '',
      'en',
      'fr',
    ]);

    closeButton?.click();
    expect(onDismiss).toHaveBeenCalledWith(textarea);
    expect(ui.isOpen()).toBe(false);
  });

  it('passes the manually selected language to the retry callback', () => {
    ui.showError(textarea, {
      code: 'INVALID_INPUT',
      message: "Couldn't detect the language.",
      retryable: true,
    });

    const select = getShadow().querySelector<HTMLSelectElement>('#lwa-error-language');
    expect(select).not.toBeNull();
    if (select) {
      select.value = 'fr';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }

    findButton('Retry')?.click();
    expect(onRetrySuggestions).toHaveBeenCalledWith(textarea, 'fr');
  });

  it('shows a spinner and disables Retry while a retry is in flight', () => {
    ui.showError(textarea, {
      code: 'CONNECTION_FAILED',
      message: 'Cannot reach local Ollama on 127.0.0.1:11434',
      retryable: true,
    });

    findButton('Retry')?.click();

    const retry = findButton('Retrying');
    expect(retry).toBeDefined();
    expect(retry?.disabled).toBe(true);
    expect(retry?.getAttribute('aria-busy')).toBe('true');
    expect(getShadow().querySelector('svg.animate-spin')).not.toBeNull();
  });

  it('shows a distinct still-cannot-detect state when the retry fails again', () => {
    const languageError = {
      code: 'INVALID_INPUT' as const,
      message: "Couldn't detect the language.",
      retryable: true,
    };
    onRetrySuggestions.mockImplementation(() => {
      ui.showError(textarea, languageError);
    });

    ui.showError(textarea, languageError);
    findButton('Retry')?.click();

    const text = getShadow().textContent;
    expect(text).toContain("Still can't detect");
    expect(text).toContain("That didn't work");
    expect(text).not.toContain("Couldn't detect the language. Try typing");
  });
});

describe('SuggestionUI quick actions', () => {
  let textarea: HTMLTextAreaElement;
  let ui: SuggestionUI;
  let onRunAction: Mock<(element: EditableFieldElement, request: unknown) => void>;
  let onCancelAction: Mock<(requestId: number) => void>;
  let onReplaceResult: Mock<(element: EditableFieldElement, text: string, original: string) => boolean>;
  let onCopyResult: Mock<(text: string) => void>;
  let onSavePromptTemplate: Mock<(name: string, instruction: string) => void>;
  let onDeletePromptTemplate: Mock<(id: string) => void>;
  let onRewriteOptionChange: Mock<(option: string) => void>;

  const shadow = (): ShadowRoot => {
    const root = (window.__LW_SHADOW_ROOTS__ ?? []).at(-1);
    if (!root) {
      throw new Error('No exposed shadow root');
    }
    return root;
  };

  const clickAction = (id: string): void => {
    shadow().querySelector<HTMLButtonElement>(`[data-action="${id}"]`)?.click();
  };

  beforeEach(() => {
    window.__LW_EXPOSE_SHADOW__ = true;
    window.__LW_SHADOW_ROOTS__ = [];
    document.body.innerHTML = '';
    textarea = document.createElement('textarea');
    textarea.value = 'Hello world from the field';
    document.body.appendChild(textarea);

    onRunAction = vi.fn();
    onCancelAction = vi.fn();
    onReplaceResult = vi.fn(() => true);
    onCopyResult = vi.fn();
    onSavePromptTemplate = vi.fn();
    onDeletePromptTemplate = vi.fn();
    onRewriteOptionChange = vi.fn();

    ui = new SuggestionUI({
      onAccept: vi.fn(),
      onReject: vi.fn(),
      onRunAction,
      onCancelAction,
      onReplaceResult,
      onCopyResult,
      onSavePromptTemplate,
      onDeletePromptTemplate,
      onRewriteOptionChange,
      resolveTargetLanguage: () => 'fr',
    });
  });

  const waitForMenuLocal = async (selector = '[data-slot="quick-actions-menu"]'): Promise<HTMLElement | null> => {
    const startTime = Date.now();
    const timeout = 1000;
    while (Date.now() - startTime < timeout) {
      const menu = shadow().querySelector<HTMLElement>(selector);
      if (menu && menu.offsetParent !== null) {
        return menu;
      }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return shadow().querySelector<HTMLElement>(selector);
  };

  afterEach(() => {
    ui.destroy();
  });

  it('does not run actions on an empty field but still opens Custom prompt', async () => {
    textarea.value = '';
    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('summarize');
    expect(onRunAction).not.toHaveBeenCalled();

    clickAction('custom_prompt');
    expect(shadow().querySelector('[data-slot="custom-prompt-input"]')).not.toBeNull();
  });

  it('prefers the current selection over the full field text', async () => {
    textarea.setSelectionRange(6, 11);
    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('summarize');

    expect(onRunAction).toHaveBeenCalledTimes(1);
    const request = onRunAction.mock.calls[0]?.[1] as {
      action: string;
      context: { sourceText: string; hasSelection: boolean };
    };
    expect(request.action).toBe('summarize');
    expect(request.context.sourceText).toBe('world');
    expect(request.context.hasSelection).toBe(true);
  });

  it('cancels the previous request when another action starts', async () => {
    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('translate');
    const first = onRunAction.mock.calls[0]?.[1] as { requestId: number };

    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('summarize');

    expect(onCancelAction).toHaveBeenCalledWith(first.requestId);
    expect(onRunAction).toHaveBeenCalledTimes(2);
  });

  it('renders a completed result with Copy, Retry, Replace and Close', async () => {
    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('summarize');
    const request = onRunAction.mock.calls[0]?.[1] as { requestId: number };

    ui.completeResult(request.requestId, 'Short summary');

    expect(shadow().textContent).toContain('Short summary');
    const buttons = Array.from(shadow().querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons).toEqual(expect.arrayContaining(['Copy', 'Retry', 'Replace', 'Close']));

    const find = (label: string): HTMLButtonElement | undefined =>
      Array.from(shadow().querySelectorAll('button')).find((b) =>
        b.textContent.includes(label),
      );
    find('Copy')?.click();
    expect(onCopyResult).toHaveBeenCalledWith('Short summary');

    find('Replace')?.click();
    expect(onReplaceResult).toHaveBeenCalledWith(textarea, 'Short summary', textarea.value);
    expect(shadow().querySelector('[data-slot="result-popover"]')).toBeNull();
  });

  it('remembers the chosen rewrite variant and runs it', async () => {
    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('rewrite');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const variant = Array.from(shadow().querySelectorAll<HTMLButtonElement>('[data-submenu] button')).find(
      (button) => button.textContent.includes('Shorten'),
    );
    variant?.click();

    expect(onRewriteOptionChange).toHaveBeenCalledWith('shorten');
    const request = onRunAction.mock.calls[0]?.[1] as {
      action: string;
      context: { rewriteVariant?: string };
    };
    expect(request.action).toBe('rewrite');
    expect(request.context.rewriteVariant).toBe('shorten');
  });

  it('shows saved templates and forwards save/delete', async () => {
    ui.setTemplates([
      { id: 'tpl-1', name: 'Tweet', instruction: 'Write a tweet', createdAt: 1 },
    ]);
    ui.showMenu(textarea);
    await waitForMenuLocal();
    clickAction('custom_prompt');

    expect(shadow().textContent).toContain('Tweet');
    const deleteButton = shadow().querySelector<HTMLButtonElement>(
      'button[aria-label="Delete Tweet"]',
    );
    deleteButton?.click();
    expect(onDeletePromptTemplate).toHaveBeenCalledWith('tpl-1');
  });
});
