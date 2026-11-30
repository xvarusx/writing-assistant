// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { SuggestionUI } from '../../src/content/suggestion-ui.ts';
import type { PendingSuggestion } from '../../src/content/correction-engine.ts';
import type { EditableFieldElement } from '../../src/content/field-detector.ts';
import type { TransformAction } from '../../src/shared/types.ts';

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

  it('mounts inside an isolated Shadow DOM container and does not leak styles', () => {
    ui.showLoading(textarea);

    const host = document.querySelector('.local-writing-assistant-host');
    expect(host).not.toBeNull();
    expect(host?.shadowRoot).not.toBeNull();

    const shadow = host?.shadowRoot;
    const container = shadow?.querySelector('.lwa-container') as HTMLElement;
    expect(container).not.toBeNull();
    expect(container.style.display).toBe('block');
  });

  it('renders loading state with spinner', () => {
    ui.showLoading(textarea);

    const shadow = document.querySelector('.local-writing-assistant-host')?.shadowRoot;
    const pill = shadow?.querySelector('.lwa-pill');
    expect(pill?.textContent).toContain('Checking...');
    expect(shadow?.querySelector('.lwa-spinner')).not.toBeNull();
  });

  it('renders error state and triggers retry callback', () => {
    ui.showError(textarea, {
      code: 'ORIGIN_FORBIDDEN',
      message: 'CORS forbidden',
      retryable: true,
    });

    const shadow = document.querySelector('.local-writing-assistant-host')?.shadowRoot;
    const popover = shadow?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('CORS 403');

    const retryBtn = shadow?.querySelector('.lwa-btn-primary') as HTMLButtonElement;
    expect(retryBtn).not.toBeNull();
    retryBtn.click();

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

    const shadow = document.querySelector('.local-writing-assistant-host')?.shadowRoot;
    const original = shadow?.querySelector('.lwa-original');
    const corrected = shadow?.querySelector('.lwa-corrected');

    expect(original?.textContent).toBe('They is here');
    expect(corrected?.textContent).toBe('They are here');

    const acceptBtn = shadow?.querySelector('.lwa-btn-primary') as HTMLButtonElement;
    expect(acceptBtn.textContent).toBe('Accept');
    acceptBtn.click();

    expect(onAccept).toHaveBeenCalledWith(textarea);

    // Test Escape dismissal
    ui.showSuggestion(textarea, suggestion);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onReject).toHaveBeenCalledWith(textarea);

    const container = shadow?.querySelector('.lwa-container') as HTMLElement;
    expect(container.style.display).toBe('none');
  });

  it('prevents default on mousedown inside container to never steal focus', () => {
    ui.showLoading(textarea);

    const shadow = document.querySelector('.local-writing-assistant-host')?.shadowRoot;
    const container = shadow?.querySelector('.lwa-container') as HTMLElement;

    const mousedownEvent = new MouseEvent('mousedown', { cancelable: true });
    container.dispatchEvent(mousedownEvent);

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

    const shadow = document.querySelector('.local-writing-assistant-host')?.shadowRoot;
    const pills = shadow?.querySelectorAll('.lwa-pill');
    const rewriteBtn = Array.from(pills ?? []).find((p) => p.textContent.includes('Rewrite'));
    expect(rewriteBtn).toBeDefined();

    rewriteBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const menu = shadow?.querySelector('.lwa-menu');
    expect(menu).not.toBeNull();

    const formalItem = Array.from(menu?.querySelectorAll('.lwa-menu-item') ?? []).find((el) =>
      el.textContent.includes('Formal'),
    );
    expect(formalItem).toBeDefined();
    formalItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onTransform).toHaveBeenCalledWith(textarea, 'make_formal');
  });

  it('renders transformation preview and applies with callback', () => {
    ui.showTransformation(textarea, 'hey guys', 'Dear colleagues,', 'make_formal');

    const shadow = document.querySelector('.local-writing-assistant-host')?.shadowRoot;
    const popover = shadow?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('make formal');
    expect(popover?.textContent).toContain('hey guys');
    expect(popover?.textContent).toContain('Dear colleagues,');

    const applyBtn = Array.from(popover?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent.includes('Apply'),
    );
    expect(applyBtn).toBeDefined();
    applyBtn?.click();

    expect(onAcceptTransformation).toHaveBeenCalledWith(textarea, 'hey guys', 'Dear colleagues,');
  });
});

describe('SuggestionUI dual suggestions panel (icon feature)', () => {
  let textarea: HTMLTextAreaElement;
  let ui: SuggestionUI;
  let onReplaceTranslation: Mock<(el: EditableFieldElement, text: string) => void>;
  let onCopyTranslation: Mock<(text: string) => void>;
  let onRegenerateTranslation: Mock<(el: EditableFieldElement) => void>;
  let onReplaceImprovement: Mock<(el: EditableFieldElement, text: string) => void>;
  let onCopyImprovement: Mock<(text: string) => void>;
  let onRegenerateImprovement: Mock<(el: EditableFieldElement) => void>;
  let onTransform: Mock<(el: EditableFieldElement, action: TransformAction) => void>;
  let onDismiss: Mock<(el: EditableFieldElement) => void>;
  let onRetrySuggestions: Mock<(el: EditableFieldElement) => void>;

  const getShadow = () =>
    document.querySelector('.local-writing-assistant-host')?.shadowRoot ?? null;

  const findButton = (label: string): HTMLButtonElement | undefined =>
    Array.from(getShadow()?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent.includes(label),
    );

  beforeEach(() => {
    document.body.innerHTML = '';
    textarea = document.createElement('textarea');
    textarea.value = 'Hello world';
    document.body.appendChild(textarea);

    onReplaceTranslation = vi.fn();
    onCopyTranslation = vi.fn();
    onRegenerateTranslation = vi.fn();
    onReplaceImprovement = vi.fn();
    onCopyImprovement = vi.fn();
    onRegenerateImprovement = vi.fn();
    onTransform = vi.fn();
    onDismiss = vi.fn();
    onRetrySuggestions = vi.fn();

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
    });
  });

  it('renders both suggestion sections with per-suggestion actions', () => {
    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'Hello world',
        translatedText: 'Bonjour le monde',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: {
        originalText: 'Hello world',
        improvedText: 'Hello, world!',
        language: 'en',
      },
    });

    const popover = getShadow()?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('English → French');
    expect(popover?.textContent).toContain('Bonjour le monde');
    expect(popover?.textContent).toContain('Improved (English)');
    expect(popover?.textContent).toContain('Hello, world!');

    // Two Replace / Copy / Regenerate triples (one per suggestion)
    const labels = Array.from(getShadow()?.querySelectorAll('button') ?? []).map(
      (b) => b.textContent,
    );
    expect(labels.filter((l) => l === 'Replace')).toHaveLength(2);
    expect(labels.filter((l) => l === 'Copy')).toHaveLength(2);
    expect(labels.filter((l) => l === 'Regenerate')).toHaveLength(2);
  });

  it('fires Replace/Copy/Regenerate callbacks for each suggestion', () => {
    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'Hello world',
        translatedText: 'Bonjour le monde',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: {
        originalText: 'Hello world',
        improvedText: 'Hello, world!',
        language: 'en',
      },
    });

    const buttons = Array.from(getShadow()?.querySelectorAll('button') ?? []);
    const replaceBtns = buttons.filter((b) => b.textContent === 'Replace');
    replaceBtns[0]?.click();
    expect(onReplaceTranslation).toHaveBeenCalledWith(textarea, 'Bonjour le monde');

    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'Hello world',
        translatedText: 'Bonjour le monde',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: {
        originalText: 'Hello world',
        improvedText: 'Hello, world!',
        language: 'en',
      },
    });
    const buttons2 = Array.from(getShadow()?.querySelectorAll('button') ?? []);
    buttons2.filter((b) => b.textContent === 'Copy')[1]?.click();
    expect(onCopyImprovement).toHaveBeenCalledWith('Hello, world!');

    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'Hello world',
        translatedText: 'Bonjour le monde',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: {
        originalText: 'Hello world',
        improvedText: 'Hello, world!',
        language: 'en',
      },
    });
    const buttons3 = Array.from(getShadow()?.querySelectorAll('button') ?? []);
    buttons3.filter((b) => b.textContent === 'Regenerate')[0]?.click();
    expect(onRegenerateTranslation).toHaveBeenCalledWith(textarea);
  });

  it('renders progressively: one suggestion can complete while the other loads', () => {
    ui.showTranslationLoading(textarea);
    ui.showImprovementLoading(textarea);
    // Both sections in loading state show per-section spinners
    expect(getShadow()?.textContent).toContain('Generating');

    ui.showTranslation(textarea, {
      originalText: 'Hello world',
      translatedText: 'Bonjour le monde',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
    });
    const popover = getShadow()?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('Bonjour le monde');
    expect(popover?.textContent).toContain('Improving…');
  });

  it('shows empty-field notice instead of suggestions', () => {
    ui.showEmpty(textarea);
    const popover = getShadow()?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('Type something first');
  });

  it('shows length-limit notice for oversized text', () => {
    ui.showLengthLimit(textarea);
    const popover = getShadow()?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('too long');
  });

  it('exposes More actions with manual transforms wired to onTransform', () => {
    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'hi',
        translatedText: 'salut',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: {
        originalText: 'hi',
        improvedText: 'Hi there',
        language: 'en',
      },
    });

    const moreToggle = findButton('More actions');
    expect(moreToggle).toBeDefined();
    moreToggle?.click();

    const formalBtn = findButton('Make formal');
    expect(formalBtn).toBeDefined();
    formalBtn?.click();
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
      improvement: {
        originalText: 'hi',
        improvedText: 'Hi there',
        language: 'en',
      },
    });

    const closeBtn = getShadow()
      ?.querySelector('button[aria-label="Close suggestions"]') as HTMLButtonElement;
    expect(closeBtn).toBeDefined();
    closeBtn.click();
    expect(onDismiss).toHaveBeenCalledWith(textarea);
    expect(ui.isOpen()).toBe(false);

    ui.showSuggestions(textarea, {
      translation: {
        originalText: 'hi',
        translatedText: 'salut',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
      },
      improvement: {
        originalText: 'hi',
        improvedText: 'Hi there',
        language: 'en',
      },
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

    const popover = getShadow()?.querySelector('.lwa-popover');
    expect(popover?.textContent).toContain('Ollama');

    findButton('Retry')?.click();
    expect(onRetrySuggestions).toHaveBeenCalledWith(textarea);
  });
});
