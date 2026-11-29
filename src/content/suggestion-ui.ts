import type { EditableFieldElement } from './field-detector.ts';
import type { PendingSuggestion } from './correction-engine.ts';
import type { SerializedError } from '../shared/types.ts';
import type { TransformAction } from '../prompts/rewriting.ts';

export interface PendingTransformation {
  originalText: string;
  transformedText: string;
  action: TransformAction;
}

export interface SuggestionUIOptions {
  onAccept: (element: EditableFieldElement) => void;
  onReject: (element: EditableFieldElement) => void;
  onRetry?: (element: EditableFieldElement) => void;
  onUndo?: (element: EditableFieldElement) => void;
  onCancel?: (element: EditableFieldElement) => void;
  onTransform?: (element: EditableFieldElement, action: TransformAction) => void;
  onAcceptTransformation?: (
    element: EditableFieldElement,
    originalText: string,
    transformedText: string,
  ) => void;
}

export class SuggestionUI {
  private readonly options: SuggestionUIOptions;
  private host: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private container: HTMLElement | null = null;

  private activeElement: EditableFieldElement | null = null;
  private currentSuggestion: PendingSuggestion | null = null;
  private currentTransformation: PendingTransformation | null = null;
  private currentStatus: 'idle' | 'loading' | 'error' = 'idle';
  private loadingLabel = 'Checking...';
  private currentError: SerializedError | null = null;
  private undoVisible = false;
  private isPopoverOpen = false;
  private isMenuOpen = false;
  private listenersAttached = false;

  constructor(options: SuggestionUIOptions) {
    this.options = options;
  }

  showLoading(element: EditableFieldElement, label = 'Checking...'): void {
    this.activeElement = element;
    this.currentStatus = 'loading';
    this.loadingLabel = label;
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.undoVisible = false;
    this.ensureMounted();
    this.updatePosition();
    this.render();
  }

  showError(element: EditableFieldElement, error?: SerializedError): void {
    this.activeElement = element;
    this.currentStatus = 'error';
    this.currentError = error ?? null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.undoVisible = false;
    this.ensureMounted();
    this.updatePosition();
    this.render();
  }

  showSuggestion(element: EditableFieldElement, suggestion: PendingSuggestion): void {
    this.activeElement = element;
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = suggestion;
    this.currentTransformation = null;
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.ensureMounted();
    this.updatePosition();
    this.render();
  }

  showTransformation(
    element: EditableFieldElement,
    originalText: string,
    transformedText: string,
    action: TransformAction,
  ): void {
    this.activeElement = element;
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = { originalText, transformedText, action };
    this.undoVisible = false;
    this.isPopoverOpen = true;
    this.isMenuOpen = false;
    this.ensureMounted();
    this.updatePosition();
    this.render();
  }

  /**
   * Hide only the loading pill. Used when a request finishes without producing
   * a suggestion (no changes, cancelled, or automatic mode) so the spinner does
   * not stay on screen forever.
   */
  hideLoading(element?: EditableFieldElement): void {
    if (element && this.activeElement !== element) {
      return;
    }
    if (this.currentStatus !== 'loading') {
      return;
    }
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.isPopoverOpen = false;
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  /** Show a persistent Undo affordance after a correction has been applied. */
  showUndo(element: EditableFieldElement): void {
    this.activeElement = element;
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.undoVisible = true;
    this.isPopoverOpen = false;
    this.isMenuOpen = false;
    this.ensureMounted();
    this.updatePosition();
    this.render();
  }

  /** Open the rewrite menu for the active field without running a correction first. */
  showAssistant(element: EditableFieldElement): void {
    this.activeElement = element;
    this.currentStatus = 'idle';
    this.currentError = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.isPopoverOpen = false;
    this.isMenuOpen = true;
    this.ensureMounted();
    this.updatePosition();
    this.render();
  }

  clear(element?: EditableFieldElement): void {
    if (element && this.activeElement !== element) {
      return;
    }
    this.activeElement = null;
    this.currentSuggestion = null;
    this.currentTransformation = null;
    this.currentStatus = 'idle';
    this.currentError = null;
    this.undoVisible = false;
    this.isPopoverOpen = false;
    this.isMenuOpen = false;
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  destroy(): void {
    if (this.listenersAttached) {
      window.removeEventListener('scroll', this.handleWindowScrollOrResize, true);
      window.removeEventListener('resize', this.handleWindowScrollOrResize);
      document.removeEventListener('keydown', this.handleKeyDown, true);
      document.removeEventListener('mousedown', this.handleOutsideClick, true);
      this.listenersAttached = false;
    }

    if (this.host && this.host.parentNode) {
      this.host.parentNode.removeChild(this.host);
    }
    this.host = null;
    this.shadow = null;
    this.container = null;
  }

  private ensureMounted(): void {
    if (this.host && document.body.contains(this.host)) {
      return;
    }

    this.host = document.createElement('div');
    this.host.className = 'local-writing-assistant-host';
    this.host.style.position = 'absolute';
    this.host.style.top = '0';
    this.host.style.left = '0';
    this.host.style.width = '0';
    this.host.style.height = '0';
    this.host.style.zIndex = '2147483647';

    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
      .lwa-container {
        position: fixed;
        z-index: 2147483647;
        pointer-events: auto;
        display: none;
        box-sizing: border-box;
      }
      .lwa-pill-group {
        display: inline-flex;
        align-items: center;
        background: #1e293b;
        border-radius: 9999px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        border: 1px solid #334155;
        overflow: hidden;
      }
      .lwa-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: #f8fafc;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        user-select: none;
        transition: background 0.15s ease;
      }
      .lwa-pill:hover {
        background: #0f172a;
      }
      .lwa-pill-sep {
        width: 1px;
        height: 14px;
        background: #475569;
      }
      .lwa-spinner {
        width: 10px;
        height: 10px;
        border: 2px solid #94a3b8;
        border-top-color: #38bdf8;
        border-radius: 50%;
        animation: lwa-spin 0.8s linear infinite;
      }
      @keyframes lwa-spin {
        to { transform: rotate(360deg); }
      }
      .lwa-popover {
        margin-top: 6px;
        background: #ffffff;
        color: #0f172a;
        width: 320px;
        max-width: 90vw;
        border-radius: 8px;
        border: 1px solid #e2e8f0;
        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
        padding: 12px;
        font-size: 13px;
        line-height: 1.5;
        box-sizing: border-box;
      }
      .lwa-menu {
        margin-top: 6px;
        background: #ffffff;
        color: #0f172a;
        width: 180px;
        border-radius: 8px;
        border: 1px solid #e2e8f0;
        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);
        padding: 4px;
        box-sizing: border-box;
      }
      .lwa-menu-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        font-size: 12px;
        border-radius: 4px;
        cursor: pointer;
        color: #334155;
      }
      .lwa-menu-item:hover {
        background: #f1f5f9;
        color: #0f172a;
      }
      .lwa-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: #64748b;
        margin-bottom: 8px;
        padding-bottom: 6px;
        border-bottom: 1px solid #f1f5f9;
      }
      .lwa-diff {
        margin-bottom: 12px;
        font-size: 13px;
      }
      .lwa-original {
        color: #94a3b8;
        text-decoration: line-through;
        margin-bottom: 4px;
        word-break: break-word;
      }
      .lwa-corrected {
        color: #047857;
        font-weight: 500;
        word-break: break-word;
      }
      .lwa-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
      }
      .lwa-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 5px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        border: none;
        transition: background 0.15s ease;
      }
      .lwa-btn-primary {
        background: #0284c7;
        color: #ffffff;
      }
      .lwa-btn-primary:hover {
        background: #0369a1;
      }
      .lwa-btn-secondary {
        background: #f1f5f9;
        color: #475569;
      }
      .lwa-btn-secondary:hover {
        background: #e2e8f0;
      }
      .lwa-error-msg {
        color: #ef4444;
        font-size: 12px;
        margin-bottom: 8px;
      }
    `;

    this.container = document.createElement('div');
    this.container.className = 'lwa-container';
    this.container.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    this.shadow.append(style, this.container);
    document.body.appendChild(this.host);

    if (!this.listenersAttached) {
      window.addEventListener('scroll', this.handleWindowScrollOrResize, true);
      window.addEventListener('resize', this.handleWindowScrollOrResize);
      document.addEventListener('keydown', this.handleKeyDown, true);
      document.addEventListener('mousedown', this.handleOutsideClick, true);
      this.listenersAttached = true;
    }
  }

  private updatePosition(): void {
    if (!this.container || !this.activeElement || !this.activeElement.isConnected) {
      return;
    }

    // `getBoundingClientRect()` is viewport-relative and the container uses
    // `position: fixed`, so do not mix in scroll offsets here.
    const rect = this.activeElement.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const cardWidth = 320;

    let left = rect.right - 140;
    if (left + cardWidth > viewportWidth - 10) {
      left = Math.max(10, viewportWidth - cardWidth - 10);
    }
    if (left < 10) {
      left = 10;
    }

    let top = rect.bottom + 4;
    if (top + 120 > viewportHeight) {
      top = Math.max(10, rect.top - 44);
    }

    this.container.style.top = `${String(top)}px`;
    this.container.style.left = `${String(left)}px`;
    this.container.style.display = 'block';
  }

  private render(): void {
    if (!this.container) {
      return;
    }
    this.container.innerHTML = '';

    if (this.currentStatus === 'loading') {
      const group = document.createElement('div');
      group.className = 'lwa-pill-group';
      const pill = document.createElement('div');
      pill.className = 'lwa-pill';
      const spinner = document.createElement('span');
      spinner.className = 'lwa-spinner';
      const text = document.createElement('span');
      text.textContent = this.loadingLabel;
      pill.append(spinner, text);
      group.appendChild(pill);
      this.container.appendChild(group);
      return;
    }

    if (this.currentStatus === 'error') {
      const group = document.createElement('div');
      group.className = 'lwa-pill-group';
      const pill = document.createElement('div');
      pill.className = 'lwa-pill';
      pill.style.background = '#7f1d1d';
      pill.textContent =
        this.currentError?.code === 'ORIGIN_FORBIDDEN' ||
        this.currentError?.code === 'CONNECTION_FAILED' ||
        this.currentError === null
          ? '⚠️ Ollama Offline'
          : '⚠️ Assistant error';
      group.appendChild(pill);

      const popover = document.createElement('div');
      popover.className = 'lwa-popover';
      const msg = document.createElement('div');
      msg.className = 'lwa-error-msg';
      const extensionId = typeof chrome !== 'undefined' && chrome.runtime.id ? chrome.runtime.id : '';
      msg.textContent =
        this.currentError?.code === 'ORIGIN_FORBIDDEN'
          ? `CORS 403: Set OLLAMA_ORIGINS="chrome-extension://${extensionId || '*'}" and restart Ollama`
          : this.currentError?.message || 'Cannot reach local Ollama on 127.0.0.1:11434';

      const actions = document.createElement('div');
      actions.className = 'lwa-actions';
      const retryBtn = document.createElement('button');
      retryBtn.className = 'lwa-btn lwa-btn-primary';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeElement) {
          this.options.onRetry?.(this.activeElement);
        }
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.className = 'lwa-btn lwa-btn-secondary';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clear();
      });

      actions.append(dismissBtn, retryBtn);
      popover.append(msg, actions);
      this.container.append(group, popover);
      return;
    }

    // Pill group: Suggestion + Rewrite Menu button
    const group = document.createElement('div');
    group.className = 'lwa-pill-group';

    const pill = document.createElement('div');
    pill.className = 'lwa-pill';
    if (this.undoVisible && !this.currentSuggestion && !this.currentTransformation) {
      pill.textContent = '↩ Undo';
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeElement) {
          this.options.onUndo?.(this.activeElement);
        }
        this.clear();
      });
    } else {
      pill.textContent = this.currentSuggestion ? '✨ Fixes' : '✨ Assistant';
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        this.isPopoverOpen = !this.isPopoverOpen;
        this.isMenuOpen = false;
        this.render();
      });
    }

    const sep = document.createElement('div');
    sep.className = 'lwa-pill-sep';

    const menuBtn = document.createElement('div');
    menuBtn.className = 'lwa-pill';
    menuBtn.textContent = 'Rewrite ▾';
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.isMenuOpen = !this.isMenuOpen;
      this.isPopoverOpen = false;
      this.render();
    });

    group.append(pill, sep, menuBtn);
    this.container.appendChild(group);

    // Tone menu dropdown
    if (this.isMenuOpen) {
      const menu = document.createElement('div');
      menu.className = 'lwa-menu';

      const items: Array<{ label: string; action: TransformAction }> = [
        { label: '🎩 Make Formal', action: 'make_formal' },
        { label: '⚡ Make Concise', action: 'make_concise' },
        { label: '✍️ Continue Writing', action: 'continue_writing' },
        { label: '🔍 Expand Idea', action: 'expand' },
      ];

      for (const item of items) {
        const itemEl = document.createElement('div');
        itemEl.className = 'lwa-menu-item';
        itemEl.textContent = item.label;
        itemEl.addEventListener('click', (e) => {
          e.stopPropagation();
          this.isMenuOpen = false;
          if (this.activeElement) {
            this.options.onTransform?.(this.activeElement, item.action);
          }
        });
        menu.appendChild(itemEl);
      }
      this.container.appendChild(menu);
      return;
    }

    // Transformation Result Preview
    if (this.currentTransformation && this.isPopoverOpen) {
      const popover = document.createElement('div');
      popover.className = 'lwa-popover';

      const header = document.createElement('div');
      header.className = 'lwa-header';
      header.textContent = `Rewrite: ${this.currentTransformation.action.replace('_', ' ')}`;

      const diff = document.createElement('div');
      diff.className = 'lwa-diff';

      const original = document.createElement('div');
      original.className = 'lwa-original';
      original.textContent = this.currentTransformation.originalText;

      const transformed = document.createElement('div');
      transformed.className = 'lwa-corrected';
      transformed.textContent = this.currentTransformation.transformedText;

      diff.append(original, transformed);

      const actions = document.createElement('div');
      actions.className = 'lwa-actions';

      const rejectBtn = document.createElement('button');
      rejectBtn.className = 'lwa-btn lwa-btn-secondary';
      rejectBtn.textContent = 'Discard';
      rejectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clear();
      });

      const acceptBtn = document.createElement('button');
      acceptBtn.className = 'lwa-btn lwa-btn-primary';
      acceptBtn.textContent = 'Apply';
      acceptBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeElement && this.currentTransformation) {
          this.options.onAcceptTransformation?.(
            this.activeElement,
            this.currentTransformation.originalText,
            this.currentTransformation.transformedText,
          );
        }
        this.clear();
      });

      actions.append(rejectBtn, acceptBtn);
      popover.append(header, diff, actions);
      this.container.appendChild(popover);
      return;
    }

    // Suggestion Popover
    if (this.currentSuggestion && this.isPopoverOpen) {
      const popover = document.createElement('div');
      popover.className = 'lwa-popover';

      const header = document.createElement('div');
      header.className = 'lwa-header';
      const modelBadge = document.createElement('span');
      modelBadge.textContent = this.currentSuggestion.model || 'Local AI';
      header.appendChild(modelBadge);

      const diff = document.createElement('div');
      diff.className = 'lwa-diff';

      const original = document.createElement('div');
      original.className = 'lwa-original';
      original.textContent = this.currentSuggestion.originalText;

      const corrected = document.createElement('div');
      corrected.className = 'lwa-corrected';
      corrected.textContent = this.currentSuggestion.correctedText;

      diff.append(original, corrected);

      const actions = document.createElement('div');
      actions.className = 'lwa-actions';

      const rejectBtn = document.createElement('button');
      rejectBtn.className = 'lwa-btn lwa-btn-secondary';
      rejectBtn.textContent = 'Ignore';
      rejectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeElement) {
          this.options.onReject(this.activeElement);
        }
        this.clear();
      });

      const acceptBtn = document.createElement('button');
      acceptBtn.className = 'lwa-btn lwa-btn-primary';
      acceptBtn.textContent = 'Accept';
      acceptBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeElement) {
          this.options.onAccept(this.activeElement);
        }
        this.clear();
      });

      actions.append(rejectBtn, acceptBtn);
      popover.append(header, diff, actions);
      this.container.appendChild(popover);
    }
  }

  private handleWindowScrollOrResize = (): void => {
    if (this.activeElement) {
      this.updatePosition();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.activeElement) {
      const element = this.activeElement;
      if (this.currentSuggestion) {
        this.options.onReject(element);
      }
      this.options.onCancel?.(element);
      this.clear();
    }
  };

  private handleOutsideClick = (e: MouseEvent): void => {
    if (!this.host || !this.activeElement) {
      return;
    }
    const target = e.target as Node | null;
    if (target && !this.host.contains(target) && !this.activeElement.contains(target)) {
      this.clear();
    }
  };
}
