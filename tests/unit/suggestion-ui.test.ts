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
