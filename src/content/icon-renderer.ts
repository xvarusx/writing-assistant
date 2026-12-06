import type { EditableFieldElement } from './field-detector.ts';
import { createShadowSurface, type ShadowSurface } from '../lib/shadow-root.ts';

/** Canonical brand mark SVG (green square, paper, black pen). */
const brandMark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <rect x="0" y="0" width="32" height="32" rx="6" fill="#0B6E5B"/>
  <g transform="translate(6, 5) rotate(-3)">
    <rect x="0" y="0" width="18" height="22" rx="1.5" fill="white"/>
    <line x1="3" y1="6" x2="15" y2="6" stroke="#7FD4C1" stroke-width="1" stroke-linecap="round"/>
    <line x1="3" y1="10.5" x2="13" y2="10.5" stroke="#7FD4C1" stroke-width="1" stroke-linecap="round"/>
  </g>
  <g transform="translate(14, 3)">
    <path d="M0 0 L16 24" stroke="black" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="16" cy="24" r="1.2" fill="black"/>
    <path d="M10 8 L14 12 L18 8" stroke="black" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </g>
</svg>`;

/**
 * Renders the in-field assistant icon in a closed shadow root, positioned
 * relative to the text field's bounding rect. Handles collision detection with
 * page-native icons (password managers, clear buttons, search icons) and
 * tracks field position on scroll/resize via requestAnimationFrame.
 */

const ICON_SIZE = 20;
const HIT_TARGET_SIZE = 24;
const PADDING = 8;
const Z_INDEX = 2147483647;

/**
 * Common selectors for page-native icons that we should avoid overlapping.
 * Includes password manager icons, clear buttons, search icons, etc.
 */
const COLLISION_SELECTORS = [
  // Password manager icons
  'button[aria-label*="password" i]',
  'button[aria-label*="1password" i]',
  'button[aria-label*="bitwarden" i]',
  'button[aria-label*="lastpass" i]',
  'button[aria-label*="keeper" i]',
  'button[aria-label*="dashlane" i]',
  'button[aria-label*="nordpass" i]',
  'button[aria-label*="roboform" i]',
  // Clear buttons
  'button[aria-label*="clear" i]',
  'button[aria-label*="delete" i]',
  'button[aria-label*="remove" i]',
  'input[type="search"] + button',
  '.clear-button',
  '.delete-button',
  // Search icons
  'button[aria-label*="search" i]',
  '.search-button',
  '.search-icon',
  // Generic icon buttons near inputs
  'input + button',
  'textarea + button',
  '[data-1p-ignore]',
  '[data-lpignore]',
  '[data-bwignore]',
  '.password-manager-icon',
  '.form-control-feedback',
] as const;

/**
 * Checks if a DOMRect overlaps with the icon's target position.
 */
function rectsOverlap(
  fieldRect: DOMRect,
  otherRect: DOMRect,
  iconSize: number,
  padding: number,
  isRtl: boolean,
): boolean {
  const iconLeft = isRtl ? fieldRect.left + padding : fieldRect.right - padding - iconSize;
  const iconRight = iconLeft + iconSize;
  const iconTop = fieldRect.top + (fieldRect.height - iconSize) / 2;
  const iconBottom = iconTop + iconSize;

  return !(
    otherRect.right < iconLeft ||
    otherRect.left > iconRight ||
    otherRect.bottom < iconTop ||
    otherRect.top > iconBottom
  );
}

/**
 * Finds the edge the icon should move to in order to avoid a page-native icon.
 * Returns the suggested icon left edge, or null if there is no collision.
 */
function findOverlappingElement(
  fieldRect: DOMRect,
  iconSize: number,
  padding: number,
  isRtl: boolean,
): number | null {
  let suggestedLeft: number | null = null;
  for (const selector of COLLISION_SELECTORS) {
    try {
      const elements = document.querySelectorAll(selector);
      for (const el of elements) {
        if (!(el instanceof HTMLElement)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rectsOverlap(fieldRect, rect, iconSize, padding, isRtl)) {
          const candidate = isRtl ? rect.right + padding : rect.left - iconSize - padding;
          suggestedLeft =
            suggestedLeft === null
              ? candidate
              : isRtl
                ? Math.max(suggestedLeft, candidate)
                : Math.min(suggestedLeft, candidate);
        }
      }
    } catch {
      // Ignore invalid selectors
    }
  }
  return suggestedLeft;
}

export class SuggestionIconRenderer {
  private readonly host: HTMLDivElement;
  private readonly surface: ShadowSurface;
  private readonly iconButton: HTMLButtonElement;
  private anchorField: EditableFieldElement | null = null;
  private animationFrameId: number | null = null;
  private lastRectKey = '';
  private lastCollisionLeft: number | null = null;
  private isRtl = false;
  private pointerOver = false;

  constructor() {
    this.host = document.createElement('div');
    this.host.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 0;
      height: 0;
      pointer-events: none;
      z-index: ${String(Z_INDEX)};
    `;

    // Closed shadow root + the shared token stylesheet: the host page can no
    // longer restyle the icon, and the icon inherits the Penpot theme.
    this.surface = createShadowSurface({ host: this.host });

    this.iconButton = this.createIconButton();
    this.surface.container.append(this.iconButton);

    document.body.appendChild(this.host);
  }

  private createIconButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-sm',
      'bg-transparent transition-transform duration-100',
      'hover:scale-105 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
      'active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed',
    ].join(' ');
    btn.style.width = `${String(HIT_TARGET_SIZE)}px`;
    btn.style.height = `${String(HIT_TARGET_SIZE)}px`;
    btn.style.opacity = '0';
    btn.style.transform = 'scale(0.8)';
    btn.style.pointerEvents = 'auto';
    btn.style.backgroundColor = 'transparent';

    // Inline SVG brand mark (green square, paper, black pen)
    btn.innerHTML = brandMark
      .replace('width="32"', `width="${String(ICON_SIZE)}"`)
      .replace('height="32"', `height="${String(ICON_SIZE)}"`)
      .replace('viewBox="0 0 32 32"', 'viewBox="0 0 32 32"');

    btn.title = 'Writing Assistant - Get suggestions';
    btn.setAttribute('aria-label', 'Open writing assistant');
    btn.setAttribute('data-lwa-icon-button', 'true');

    // Pointer state tracking on the button itself (the host is pointer-transparent)
    btn.addEventListener('pointerenter', () => {
      this.pointerOver = true;
    });
    btn.addEventListener('pointerleave', () => {
      this.pointerOver = false;
    });
    // Prevent mousedown from moving focus out of the writing field
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });

    return btn;
  }

  /**
   * Shows the icon for the given field.
   * @param field - The text field to anchor the icon to
   * @param onClick - Callback fired when the icon is clicked
   */
  showFor(field: EditableFieldElement, onClick: () => void): void {
    if (this.anchorField === field) return;

    this.anchorField = field;
    // A different field can share the same bounding rect; recompute direction
    // and collision avoidance instead of reusing the previous field's cache.
    this.lastRectKey = '';
    this.lastCollisionLeft = null;
    this.iconButton.onclick = (e) => {
      e.stopPropagation();
      onClick();
    };

    this.updatePosition();
    this.iconButton.style.opacity = '1';
    this.iconButton.style.transform = 'scale(1)';
    this.host.dataset.lwaIcon = 'visible';
    this.startTracking();
  }

  /** Focuses the inner button without scrolling the page. */
  focus(): void {
    this.iconButton.focus({ preventScroll: true });
  }

  /** Hides the icon and stops position tracking. */
  hide(): void {
    this.stopTracking();
    this.iconButton.style.opacity = '0';
    this.iconButton.style.transform = 'scale(0.8)';
    this.host.dataset.lwaIcon = 'hidden';
    this.anchorField = null;
    this.lastRectKey = '';
    this.lastCollisionLeft = null;
  }

  /** Whether the icon host currently owns focus (clicked or tabbed to). */
  isFocused(): boolean {
    return document.activeElement === this.host;
  }

  /** Whether the pointer is currently over the icon button. */
  isPointerOver(): boolean {
    return this.pointerOver;
  }

  /** Whether the given node is the icon host or inside its shadow tree. */
  contains(node: Node | null): boolean {
    if (!node) return false;
    return this.host === node || this.host.contains(node);
  }

  /** Viewport-relative rect of the visible icon button, or null when hidden. */
  getButtonRect(): DOMRect | null {
    if (!this.anchorField || !this.anchorField.isConnected) {
      return null;
    }
    return this.iconButton.getBoundingClientRect();
  }

  /** The field the icon is currently anchored to, if visible. */
  getAnchorField(): EditableFieldElement | null {
    return this.anchorField;
  }

  /** Updates the icon position based on the anchor field's current bounding rect. */
  private updatePosition(): void {
    if (!this.anchorField || !this.anchorField.isConnected) {
      this.hide();
      return;
    }

    const rect = this.anchorField.getBoundingClientRect();
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    const isMultiLine =
      this.anchorField.tagName === 'TEXTAREA' ||
      (this.anchorField instanceof HTMLElement &&
        this.anchorField.getAttribute('contenteditable') === 'true');

    let top: number;
    if (isMultiLine) {
      top = rect.top + PADDING;
    } else {
      top = rect.top + (rect.height - ICON_SIZE) / 2;
    }

    let left = this.isRtl
      ? rect.left + PADDING + scrollbarWidth
      : rect.right - ICON_SIZE - PADDING - scrollbarWidth;

    // Collision detection is the expensive part (DOM queries), so only re-run
    // it when the field's rect actually moved since the last frame.
    const rectKey = `${String(rect.top)}:${String(rect.left)}:${String(rect.width)}:${String(rect.height)}`;
    if (rectKey !== this.lastRectKey) {
      this.lastRectKey = rectKey;
      this.isRtl = window.getComputedStyle(this.anchorField).direction === 'rtl';
      this.lastCollisionLeft = findOverlappingElement(rect, ICON_SIZE, PADDING, this.isRtl);
      left = this.isRtl
        ? rect.left + PADDING + scrollbarWidth
        : rect.right - ICON_SIZE - PADDING - scrollbarWidth;
    }
    if (this.lastCollisionLeft !== null) {
      left = this.isRtl
        ? Math.max(left, this.lastCollisionLeft)
        : Math.min(left, this.lastCollisionLeft);
    }

    // Clamp to viewport
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    top = Math.max(PADDING, Math.min(top, viewportHeight - ICON_SIZE - PADDING));
    left = Math.max(PADDING, Math.min(left, viewportWidth - ICON_SIZE - PADDING - scrollbarWidth));

    this.host.style.top = `${String(top)}px`;
    this.host.style.left = `${String(left)}px`;
  }

  private startTracking(): void {
    if (this.animationFrameId !== null) return;
    const tick = () => {
      this.updatePosition();
      this.animationFrameId = requestAnimationFrame(tick);
    };
    tick();
  }

  private stopTracking(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  /** Destroys the icon renderer and cleans up DOM. */
  destroy(): void {
    this.stopTracking();
    this.surface.destroy();
    this.iconButton.onclick = null;
  }
}
