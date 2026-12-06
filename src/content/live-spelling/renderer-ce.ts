/**
 * ContentEditable renderer using CSS Custom Highlight API.
 * Falls back to a rect overlay if the API is unavailable.
 */

import type { EditableFieldElement } from '../field-detector.ts';
import { domPointFromOffset } from '../field-text.ts';
import { getFieldModel } from '../../shared/spell/word-range.ts';
import type { UnderlineSpan } from './controller.ts';

/**
 * Check if CSS Custom Highlight API is supported.
 */
function supportsCustomHighlights(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.highlights !== 'undefined' &&
    typeof Highlight !== 'undefined' &&
    typeof Highlight.prototype.add === 'function'
  );
}

/**
 * Renderer for contenteditable fields using CSS Custom Highlights.
 */
export class ContentEditableRenderer {
  private field: HTMLElement;
  private highlight: Highlight | null = null;
  private ranges: Map<string, Range> = new Map();
  private styleInjected = false;
  private fallbackOverlay: HTMLDivElement | null = null;
  private fallbackShadow: ShadowRoot | null = null;
  private useFallback = false;
  private destroyed = false;

  constructor(field: EditableFieldElement) {
    if (!(field instanceof HTMLElement)) {
      throw new Error('ContentEditableRenderer only supports HTMLElement');
    }
    this.field = field;

    if (!supportsCustomHighlights()) {
      this.useFallback = true;
      this.initFallback();
    } else {
      this.injectStyles();
    }
  }

  /**
   * Inject the ::highlight styles into the document.
   */
  private injectStyles(): void {
    if (this.styleInjected) return;

    const style = document.createElement('style');
    style.id = 'live-spelling-highlights';
    style.textContent = `
      ::highlight(live-spelling) {
        text-decoration: underline wavy #dc2626;
        text-decoration-skip-ink: none;
        text-decoration-thickness: 1.5px;
      }
    `;
    document.head.appendChild(style);
    this.styleInjected = true;

    // Register the highlight
    this.highlight = new Highlight();
    CSS.highlights.set('live-spelling', this.highlight);
  }

  /**
   * Initialize fallback overlay for browsers without Custom Highlights.
   */
  private initFallback(): void {
    const host = document.createElement('div');
    host.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      pointer-events: none;
      z-index: 2147483647;
      contain: strict;
    `;
    this.fallbackShadow = host.attachShadow({ mode: 'closed' });

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: absolute;
      top: 0;
      left: 0;
      pointer-events: none;
    `;
    this.fallbackShadow.appendChild(overlay);
    this.fallbackOverlay = overlay;
    document.documentElement.appendChild(host);
  }

  /**
   * Create a Range from absolute offsets using the field text model.
   */
  private createRange(
    model: {
      root: HTMLElement;
      text: string;
      segments: Array<{ node: Text; start: number; end: number }>;
      isInputLike: boolean;
    },
    start: number,
    end: number,
  ): Range | null {
    try {
      const startPoint = domPointFromOffset(model, start);
      const endPoint = domPointFromOffset(model, end);

      const range = document.createRange();
      range.setStart(startPoint.node, startPoint.offset);
      range.setEnd(endPoint.node, endPoint.offset);
      return range;
    } catch {
      return null;
    }
  }

  /**
   * Render underlines using CSS Custom Highlights.
   */
  private renderHighlights(spans: UnderlineSpan[]): DOMRectReadOnly[][] {
    if (!this.highlight) return [];

    // Clear existing ranges
    this.highlight.clear();

    const rects: DOMRectReadOnly[][] = [];

    for (const span of spans) {
      const model = getFieldModel(this.field);
      const range = this.createRange(model, span.start, span.end);
      if (!range) {
        rects.push([]);
        continue;
      }

      const key = `${String(span.start)}:${String(span.end)}`;
      this.ranges.set(key, range);
      this.highlight.add(range);

      // Get rects for hit-testing
      const clientRects = range.getClientRects();
      rects.push(Array.from(clientRects));
    }

    return rects;
  }

  /**
   * Render underlines using fallback overlay.
   */
  private renderFallback(spans: UnderlineSpan[]): DOMRectReadOnly[][] {
    if (!this.fallbackOverlay) return [];

    const rect = this.field.getBoundingClientRect();
    this.fallbackOverlay.style.left = String(rect.left + window.scrollX) + 'px';
    this.fallbackOverlay.style.top = String(rect.top + window.scrollY) + 'px';
    this.fallbackOverlay.style.width = String(rect.width) + 'px';
    this.fallbackOverlay.style.height = String(rect.height) + 'px';

    // Clear previous
    this.fallbackOverlay.innerHTML = '';

    const rects: DOMRectReadOnly[][] = [];

    for (const span of spans) {
      const model = getFieldModel(this.field);
      const range = this.createRange(model, span.start, span.end);
      if (!range) {
        rects.push([]);
        continue;
      }

      // Create underline element for each rect
      const clientRects = range.getClientRects();
      const spanRects: DOMRectReadOnly[] = [];

      for (const clientRect of Array.from(clientRects)) {
        const underline = document.createElement('div');
        underline.style.cssText = `
          position: absolute;
          left: ${String(clientRect.left - rect.left)}px;
          top: ${String(clientRect.top - rect.top)}px;
          width: ${String(clientRect.width)}px;
          height: ${String(clientRect.height)}px;
          border-bottom: 1.5px solid #dc2626;
          border-bottom-style: wavy;
          pointer-events: none;
        `;
        this.fallbackOverlay.appendChild(underline);
        spanRects.push(clientRect);
      }

      rects.push(spanRects);
    }

    return rects;
  }

  /**
   * Render underlines for the given spans.
   * Returns array of rect arrays for each span (for hit-testing).
   */
  render(spans: UnderlineSpan[]): DOMRectReadOnly[][] {
    if (this.destroyed) return [];

    if (this.useFallback) {
      return this.renderFallback(spans);
    }
    return this.renderHighlights(spans);
  }

  /**
   * Clear all underlines.
   */
  clear(): void {
    if (this.useFallback) {
      if (this.fallbackOverlay) {
        this.fallbackOverlay.innerHTML = '';
      }
    } else if (this.highlight) {
      this.highlight.clear();
      this.ranges.clear();
    }
  }

  /**
   * Show a subtle notice.
   */
  showNotice(message: string): void {
    // For contenteditable, we could inject a notice near the field
    // For now, use a simple approach
    const existing = document.querySelector('.spell-notice-ce');
    if (existing) existing.remove();

    const notice = document.createElement('div');
    notice.className = 'spell-notice-ce';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    notice.textContent = message;
    notice.style.cssText = `
      position: fixed;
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
      z-index: 2147483647;
    `;
    document.body.appendChild(notice);

    setTimeout(() => {
      if (notice.parentElement) notice.remove();
    }, 5000);
  }

  /**
   * Reposition (mainly for fallback).
   */
  reposition(): void {
    if (this.useFallback && this.fallbackOverlay) {
      const rect = this.field.getBoundingClientRect();
      this.fallbackOverlay.style.left = String(rect.left + window.scrollX) + 'px';
      this.fallbackOverlay.style.top = String(rect.top + window.scrollY) + 'px';
      this.fallbackOverlay.style.width = String(rect.width) + 'px';
      this.fallbackOverlay.style.height = String(rect.height) + 'px';
    }
  }

  /**
   * Destroy the renderer and clean up.
   */
  destroy(): void {
    this.destroyed = true;
    this.clear();

    if (this.useFallback) {
      const host = this.fallbackOverlay?.parentElement?.parentElement;
      if (host?.parentElement) {
        host.parentElement.removeChild(host);
      }
      this.fallbackOverlay = null;
      this.fallbackShadow = null;
    } else {
      if (this.highlight) {
        CSS.highlights.delete('live-spelling');
        this.highlight = null;
      }
    }
  }
}
