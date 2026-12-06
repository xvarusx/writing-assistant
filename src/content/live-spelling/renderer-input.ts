/**
 * Mirrored overlay renderer for input and textarea elements.
 * Creates a transparent mirror that copies the field's computed style and draws
 * wavy red underlines using text-decoration.
 */

import type { EditableFieldElement } from '../field-detector.ts';
import { readFieldText } from '../field-text.ts';
import type { UnderlineSpan } from './controller.ts';

/**
 * Renderer for input/textarea fields using a mirrored overlay.
 */
export class InputRenderer {
  private field: HTMLInputElement | HTMLTextAreaElement;
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private mirror: HTMLDivElement;
  private observer: ResizeObserver | null = null;
  private scrollHandler: (() => void) | null = null;
  private resizeHandler: (() => void) | null = null;
  private destroyed = false;

  constructor(field: EditableFieldElement) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
      throw new Error('InputRenderer only supports input and textarea elements');
    }
    this.field = field;
    this.host = this.createHost();
    this.shadow = this.host.attachShadow({ mode: 'closed' });
    this.mirror = this.createMirror();
    this.shadow.appendChild(this.mirror);
    document.documentElement.appendChild(this.host);

    this.setupSync();
    this.syncStyles();
    this.syncPosition();
  }

  /**
   * Create the fixed-position host element.
   */
  private createHost(): HTMLDivElement {
    const host = document.createElement('div');
    host.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      pointer-events: none;
      z-index: 2147483647;
      contain: strict;
    `;
    return host;
  }

  /**
   * Create the mirror element that copies the field's text and styling.
   */
  private createMirror(): HTMLDivElement {
    const mirror = document.createElement('div');
    mirror.style.cssText = `
      position: absolute;
      top: 0;
      left: 0;
      white-space: pre-wrap;
      word-wrap: break-word;
      overflow: hidden;
      pointer-events: none;
      color: transparent;
      background: transparent;
    `;
    return mirror;
  }

  /**
   * Set up synchronization listeners.
   */
  private setupSync(): void {
    // ResizeObserver for field size changes
    this.observer = new ResizeObserver(() => {
      if (!this.destroyed) {
        this.syncPosition();
        this.syncStyles();
      }
    });
    this.observer.observe(this.field);

    // Window resize
    this.resizeHandler = () => {
      if (!this.destroyed) this.syncPosition();
    };
    window.addEventListener('resize', this.resizeHandler);

    // Scroll sync (capture phase to catch all scrolls)
    this.scrollHandler = () => {
      if (!this.destroyed) this.syncScroll();
    };
    document.addEventListener('scroll', this.scrollHandler, { capture: true, passive: true });
    this.field.addEventListener('scroll', this.scrollHandler, { passive: true });
  }

  /**
   * Copy computed styles from field to mirror.
   */
  private syncStyles(): void {
    const style = getComputedStyle(this.field);

    // Copy all relevant text and layout properties
    const properties = [
      'font-family',
      'font-size',
      'font-weight',
      'font-style',
      'font-stretch',
      'font-variant',
      'font-kerning',
      'font-feature-settings',
      'font-variation-settings',
      'line-height',
      'letter-spacing',
      'word-spacing',
      'text-transform',
      'text-indent',
      'text-align',
      'direction',
      'unicode-bidi',
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'border-top-width',
      'border-right-width',
      'border-bottom-width',
      'border-left-width',
      'box-sizing',
      'width',
      'height',
      'min-width',
      'min-height',
      'white-space',
      'word-break',
      'overflow-wrap',
      'tab-size',
    ];

    for (const prop of properties) {
      this.mirror.style.setProperty(prop, style.getPropertyValue(prop));
    }

    // Force width/height to match field's content box
    const rect = this.field.getBoundingClientRect();
    this.mirror.style.width = String(rect.width) + 'px';
    this.mirror.style.height = String(rect.height) + 'px';

    // Match scroll position
    this.mirror.style.transform = `translate(-${String(this.field.scrollLeft)}px, -${String(this.field.scrollTop)}px)`;
  }

  /**
   * Sync host position to field's viewport position.
   */
  private syncPosition(): void {
    const rect = this.field.getBoundingClientRect();
    this.host.style.top = String(rect.top + window.scrollY) + 'px';
    this.host.style.left = String(rect.left + window.scrollX) + 'px';
    this.host.style.width = String(rect.width) + 'px';
    this.host.style.height = String(rect.height) + 'px';
  }

  /**
   * Sync scroll position.
   */
  private syncScroll(): void {
    this.mirror.style.transform = `translate(-${String(this.field.scrollLeft)}px, -${String(this.field.scrollTop)}px)`;
  }

  /**
   * Build the mirror text with underlined spans.
   */
  private buildMirror(spans: UnderlineSpan[]): DOMRectReadOnly[][] {
    const text = readFieldText(this.field);
    if (!text) {
      this.mirror.textContent = '';
      return [];
    }

    // Sort spans by start position
    const sortedSpans = [...spans].sort((a, b) => a.start - b.start);

    // Build HTML with underlined spans
    let html = '';
    let lastEnd = 0;

    for (const span of sortedSpans) {
      // Add text before this span
      if (span.start > lastEnd) {
        const beforeText = text.slice(lastEnd, span.start);
        html += this.escapeHtml(beforeText);
      }

      // Add underlined word
      const wordText = text.slice(span.start, span.end);
      html += `<span class="spell-underline" data-language="${span.language}">${this.escapeHtml(wordText)}</span>`;

      lastEnd = span.end;
    }

    // Add remaining text
    if (lastEnd < text.length) {
      html += this.escapeHtml(text.slice(lastEnd));
    }

    this.mirror.innerHTML = html;

    // Measure rects for each underline
    const rects: DOMRectReadOnly[][] = [];
    const underlines = this.mirror.querySelectorAll('.spell-underline');
    for (const underline of underlines) {
      const clientRects = underline.getClientRects();
      rects.push(Array.from(clientRects));
    }

    return rects;
  }

  /**
   * Escape HTML special characters.
   */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"')
      .replace(/'/g, '&#039;');
  }

  /**
   * Inject the highlight styles into the shadow root.
   */
  private ensureStyles(): void {
    if (this.shadow.querySelector('#spell-styles')) return;

    const style = document.createElement('style');
    style.id = 'spell-styles';
    style.textContent = `
      .spell-underline {
        text-decoration: underline wavy #dc2626;
        text-decoration-skip-ink: none;
        text-decoration-thickness: 1.5px;
        -webkit-text-decoration: underline wavy #dc2626;
        -webkit-text-decoration-skip: none;
      }
      .spell-underline[data-language="fr"] {
        /* Same style for both languages */
      }
    `;
    this.shadow.appendChild(style);
  }

  /**
   * Render underlines for the given spans.
   * Returns array of rect arrays for each span (for hit-testing).
   */
  render(spans: UnderlineSpan[]): DOMRectReadOnly[][] {
    if (this.destroyed) return [];
    this.ensureStyles();
    return this.buildMirror(spans);
  }

  /**
   * Clear all underlines.
   */
  clear(): void {
    this.mirror.innerHTML = '';
  }

  /**
   * Show a subtle notice.
   */
  showNotice(message: string): void {
    // Remove existing notice
    const existing = this.shadow.querySelector('.spell-notice');
    if (existing) existing.remove();

    const notice = document.createElement('div');
    notice.className = 'spell-notice';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    notice.textContent = message;
    notice.style.cssText = `
      position: absolute;
      top: 4px;
      right: 4px;
      padding: 4px 8px;
      background: rgba(0, 0, 0, 0.7);
      color: white;
      font-size: 11px;
      border-radius: 4px;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0.8;
    `;
    this.shadow.appendChild(notice);

    // Auto-remove after 5 seconds
    setTimeout(() => {
      if (notice.parentElement) notice.remove();
    }, 5000);
  }

  /**
   * Reposition the overlay (called on scroll/resize).
   */
  reposition(): void {
    if (this.destroyed) return;
    this.syncPosition();
    this.syncScroll();
  }

  /**
   * Destroy the renderer and clean up.
   */
  destroy(): void {
    this.destroyed = true;

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.scrollHandler) {
      document.removeEventListener('scroll', this.scrollHandler, { capture: true });
      this.field.removeEventListener('scroll', this.scrollHandler);
      this.scrollHandler = null;
    }
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }

    if (this.host.parentElement) {
      this.host.parentElement.removeChild(this.host);
    }
  }
}
