import type { EditableFieldElement } from './field-detector.ts';

/**
 * Renders the suggestion icon in a closed shadow root, positioned relative to
 * the text field's bounding rect. Handles collision detection with page-native
 * icons (password managers, clear buttons, search icons) and tracks field
 * position on scroll/resize via requestAnimationFrame.
 */

const ICON_SIZE = 20;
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
): boolean {
  const iconRight = fieldRect.right - padding;
  const iconLeft = iconRight - iconSize;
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
 * Finds the leftmost overlapping element that would collide with the icon.
 * Returns the left edge of the overlapping element, or null if no collision.
 */
function findOverlappingElement(
  fieldRect: DOMRect,
  iconSize: number,
  padding: number,
): number | null {
  for (const selector of COLLISION_SELECTORS) {
    try {
      const elements = document.querySelectorAll(selector);
      for (const el of elements) {
        if (!(el instanceof HTMLElement)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rectsOverlap(fieldRect, rect, iconSize, padding)) {
          return rect.left;
        }
      }
    } catch {
      // Ignore invalid selectors
    }
  }
  return null;
}

export class SuggestionIconRenderer {
  private readonly host: HTMLDivElement;
  private readonly shadow: ShadowRoot;
  private readonly iconButton: HTMLButtonElement;
  private anchorField: EditableFieldElement | null = null;
  private animationFrameId: number | null = null;
  private lastRectKey = '';
  private lastCollisionShift = 0;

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

    this.shadow = this.host.attachShadow({ mode: 'closed' });

    this.iconButton = this.createIconButton();
    this.shadow.append(this.iconButton);

    document.body.appendChild(this.host);
  }

  private createIconButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = `
      width: ${String(ICON_SIZE)}px;
      height: ${String(ICON_SIZE)}px;
      border: none;
      border-radius: 4px;
      background: var(--lwa-icon-bg, #1e293b);
      color: var(--lwa-icon-color, #f8fafc);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
      transition: transform 0.1s ease, background 0.1s ease;
      opacity: 0;
      transform: scale(0.8);
      pointer-events: auto;
    `;

    // Inline SVG icon (sparkle/magic wand)
    btn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 2l2 4 4 2 2-4-4-2-4 2-2 4z"/>
        <path d="M8 14l2 4 4-2 4 2-2-4 2-4-4-2z"/>
        <path d="M16 18l2-4 4 2-2 4-4 2z"/>
      </svg>
    `;

    btn.title = 'Writing Assistant - Get suggestions';
    btn.setAttribute('aria-label', 'Writing Assistant');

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

  /** Hides the icon and stops position tracking. */
  hide(): void {
    this.stopTracking();
    this.iconButton.style.opacity = '0';
    this.iconButton.style.transform = 'scale(0.8)';
    this.host.dataset.lwaIcon = 'hidden';
    this.anchorField = null;
    this.lastRectKey = '';
    this.lastCollisionShift = 0;
  }

  /** Whether the icon host currently owns focus (clicked or tabbed to). */
  isFocused(): boolean {
    return document.activeElement === this.host;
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

    let left = rect.right - ICON_SIZE - PADDING - scrollbarWidth;

    // Collision detection is the expensive part (DOM queries), so only re-run
    // it when the field's rect actually moved since the last frame.
    const rectKey = `${String(rect.top)}:${String(rect.left)}:${String(rect.width)}:${String(rect.height)}`;
    if (rectKey !== this.lastRectKey) {
      this.lastRectKey = rectKey;
      const overlappingLeft = findOverlappingElement(rect, ICON_SIZE, PADDING);
      this.lastCollisionShift = overlappingLeft !== null ? overlappingLeft - ICON_SIZE - PADDING : 0;
    }
    if (this.lastCollisionShift !== 0) {
      left = Math.min(left, this.lastCollisionShift);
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
    this.host.remove();
    this.iconButton.onclick = null;
  }
}