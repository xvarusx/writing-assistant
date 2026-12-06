/**
 * Correction menu for right-click on underlined words.
 * Uses capture-phase contextmenu listener and hit-testing against word rects.
 */

import type { EditableFieldElement } from '../field-detector.ts';
import { resolveEditableFieldFromTarget } from '../field-detector.ts';
import type { UnderlineSpan } from './controller.ts';

interface MenuCallbacks {
  onSuggestionClick: (suggestion: string) => void;
  onIgnore: () => void;
  onAddToDictionary: () => void;
  onClose: () => void;
}

interface MenuState {
  fieldKey: string;
  word: string;
  start: number;
  end: number;
  language: 'en' | 'fr';
  textSnapshot: string;
  caretOffset: number;
  anchorRect: DOMRect;
  suggestions: string[];
  status: 'open' | 'loading-suggestions' | 'closed';
}

export class CorrectionMenu {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private menu: HTMLDivElement | null = null;
  private state: MenuState;
  private callbacks: MenuCallbacks;
  private clickHandler: ((e: MouseEvent) => void) | null = null;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private contextMenuHandler: ((e: MouseEvent) => void) | null = null;
  private focusedIndex = 0;

  constructor(state: MenuState, callbacks: MenuCallbacks) {
    this.state = { ...state, status: 'open', suggestions: [] };
    this.callbacks = callbacks;

    this.host = document.createElement('div');
    this.host.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      pointer-events: none;
      z-index: 2147483647;
      contain: strict;
    `;
    this.shadow = this.host.attachShadow({ mode: 'closed' });
    document.documentElement.appendChild(this.host);
  }

  /**
   * Open the menu at the anchor position.
   */
  open(): void {
    this.buildMenu();
    this.positionMenu();
    this.attachHandlers();
    this.focusFirstItem();
  }

  /**
   * Build the menu DOM structure.
   */
  private buildMenu(): void {
    this.menu = document.createElement('div');
    this.menu.setAttribute('role', 'menu');
    this.menu.setAttribute('aria-orientation', 'vertical');
    this.menu.style.cssText = `
      position: absolute;
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      min-width: 180px;
      max-width: 280px;
      padding: 4px 0;
      font: 13px system-ui, -apple-system, sans-serif;
      color: #1e293b;
      pointer-events: auto;
    `;

    const items: HTMLDivElement[] = [];

    // Suggestions
    for (let i = 0; i < this.state.suggestions.length && i < 5; i++) {
      const suggestion = this.state.suggestions[i];
      if (!suggestion) continue;
      const item = this.createMenuItem(suggestion, () => {
        this.callbacks.onSuggestionClick(suggestion);
      });
      items.push(item);
      this.menu.appendChild(item);
    }

    // Separator if we have suggestions
    if (this.state.suggestions.length > 0) {
      const separator = document.createElement('div');
      separator.style.cssText = `
        height: 1px;
        background: #e2e8f0;
        margin: 4px 8px;
      `;
      this.menu.appendChild(separator);
    }

    // Ignore
    const ignoreItem = this.createMenuItem('Ignore', () => {
      this.callbacks.onIgnore();
    });
    items.push(ignoreItem);
    this.menu.appendChild(ignoreItem);

    // Add to dictionary
    const addItem = this.createMenuItem('Add to dictionary', () => {
      this.callbacks.onAddToDictionary();
    });
    items.push(addItem);
    this.menu.appendChild(addItem);

    this.shadow.appendChild(this.menu);
    this.menu.querySelectorAll('[role="menuitem"]').forEach((el, idx) => {
      el.setAttribute('tabindex', idx === 0 ? '0' : '-1');
    });
  }

  /**
   * Create a menu item element.
   */
  private createMenuItem(text: string, onClick: () => void): HTMLDivElement {
    const item = document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '-1');
    item.textContent = text;
    item.style.cssText = `
      padding: 8px 12px;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `;

    item.addEventListener('mouseenter', () => {
      this.highlightItem(item);
    });
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });

    return item;
  }

  /**
   * Position the menu near the anchor rect, clamped to viewport.
   */
  private positionMenu(): void {
    if (!this.menu) return;

    const anchor = this.state.anchorRect;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Get menu dimensions (need to measure after adding to DOM)
    requestAnimationFrame(() => {
      if (!this.menu) return;

      const menuRect = this.menu.getBoundingClientRect();
      let left = anchor.left;
      let top = anchor.bottom + 4;

      // Horizontal clamping
      if (left + menuRect.width > viewportWidth - 8) {
        left = viewportWidth - menuRect.width - 8;
      }
      if (left < 8) left = 8;

      // Vertical clamping - try above if no space below
      if (top + menuRect.height > viewportHeight - 8) {
        const aboveTop = anchor.top - menuRect.height - 4;
        if (aboveTop >= 8) {
          top = aboveTop;
        } else {
          top = viewportHeight - menuRect.height - 8;
        }
      }
      if (top < 8) top = 8;

      this.menu.style.left = String(left + window.scrollX) + 'px';
      this.menu.style.top = String(top + window.scrollY) + 'px';
    });
  }

  /**
   * Attach event handlers for menu interaction.
   */
  private attachHandlers(): void {
    // Close on Escape
    this.keydownHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }

      if (!this.menu) return;

      const items = Array.from(this.menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter(
        (el): el is HTMLDivElement => el instanceof HTMLDivElement,
      );

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.focusedIndex = Math.min(this.focusedIndex + 1, items.length - 1);
        const item = items[this.focusedIndex];
        if (item) this.highlightItem(item);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.focusedIndex = Math.max(this.focusedIndex - 1, 0);
        const item = items[this.focusedIndex];
        if (item) this.highlightItem(item);
      } else if (e.key === 'Home') {
        e.preventDefault();
        this.focusedIndex = 0;
        const item = items[0];
        if (item) this.highlightItem(item);
      } else if (e.key === 'End') {
        e.preventDefault();
        this.focusedIndex = items.length - 1;
        const item = items[items.length - 1];
        if (item) this.highlightItem(item);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        items[this.focusedIndex]?.click();
      }
    };
    document.addEventListener('keydown', this.keydownHandler, { capture: true });

    // Close on outside click
    this.clickHandler = (e: MouseEvent) => {
      if (
        this.menu &&
        !this.menu.contains(e.target as Node) &&
        !this.host.contains(e.target as Node)
      ) {
        this.close();
      }
    };
    document.addEventListener('click', this.clickHandler, { capture: true });

    // Prevent context menu from opening again while menu is open
    this.contextMenuHandler = (e: MouseEvent) => {
      if (this.menu && this.menu.contains(e.target as Node)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('contextmenu', this.contextMenuHandler, { capture: true });
  }

  /**
   * Highlight/focus a menu item.
   */
  private highlightItem(item: HTMLDivElement): void {
    if (!this.menu) return;

    const items = Array.from(this.menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter(
      (el): el is HTMLDivElement => el instanceof HTMLDivElement,
    );
    for (const el of items) {
      el.style.background = '';
      el.style.color = '#1e293b';
      el.setAttribute('tabindex', '-1');
    }
    item.style.background = '#3b82f6';
    item.style.color = 'white';
    item.setAttribute('tabindex', '0');
    item.focus({ preventScroll: true });

    this.focusedIndex = items.indexOf(item);
  }

  /**
   * Focus the first item.
   */
  private focusFirstItem(): void {
    if (!this.menu) return;
    const first = this.menu.querySelector<HTMLElement>('[role="menuitem"]');
    if (first instanceof HTMLDivElement) {
      this.highlightItem(first);
    }
  }

  /**
   * Update suggestions when they arrive from the background.
   */
  setSuggestions(suggestions: string[]): void {
    this.state.suggestions = suggestions;
    // Rebuild menu with new suggestions
    if (this.menu) {
      this.shadow.innerHTML = '';
      this.buildMenu();
      this.positionMenu();
      this.focusFirstItem();
    }
  }

  /**
   * Check if menu is open for a specific word.
   */
  isOpenForWord(word: string): boolean {
    return this.state.status === 'open' && this.state.word === word;
  }

  /**
   * Get the word range.
   */
  getRange(): { start: number; end: number } {
    return { start: this.state.start, end: this.state.end };
  }

  /**
   * Close the menu and clean up.
   */
  close(): void {
    if (this.state.status === 'closed') return;

    this.state.status = 'closed';

    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler, { capture: true });
      this.keydownHandler = null;
    }
    if (this.clickHandler) {
      document.removeEventListener('click', this.clickHandler, { capture: true });
      this.clickHandler = null;
    }
    if (this.contextMenuHandler) {
      document.removeEventListener('contextmenu', this.contextMenuHandler, { capture: true });
      this.contextMenuHandler = null;
    }

    if (this.host.parentElement) {
      this.host.parentElement.removeChild(this.host);
    }

    this.callbacks.onClose();
  }
}

/**
 * Capture-phase contextmenu handler for the document.
 * Hit-tests against underlined words and opens the correction menu.
 */
export function createContextMenuHandler(
  getController: () => {
    currentSession: {
      fieldKey: string;
      spans: UnderlineSpan[];
      element: EditableFieldElement;
    } | null;
    enabled: boolean;
    checkerAvailable: boolean;
  } | null,
  openMenu: (clientX: number, clientY: number) => boolean,
): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    const controller = getController();
    if (!controller || !controller.enabled || !controller.checkerAvailable) return;

    const session = controller.currentSession;
    if (!session) return;

    // Check if target is in an eligible field
    const target = e.target as Node;
    const field = resolveEditableFieldFromTarget(target, {
      excludedSelectors: [],
    });
    if (!field || field !== session.element) return;

    // Hit test
    if (openMenu(e.clientX, e.clientY)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  };
}
