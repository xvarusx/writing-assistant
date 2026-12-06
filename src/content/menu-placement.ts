import { computePosition, flip, offset, shift, size } from '@floating-ui/dom';

/** Space between icon/menu and popover. */
export const MENU_GAP = 8;

/** Minimum space between popover and viewport edge. */
export const VIEWPORT_PADDING = 10;

/**
 * Positions the quick-actions menu anchored to the icon button.
 * @param iconButton - The icon button element
 * @param menuElement - The menu content element
 * @returns Positioning coordinates and metadata
 */
export async function positionMenu(
  iconButton: HTMLElement,
  menuElement: HTMLElement,
): Promise<{ x: number; y: number }> {
  const result = await computePosition(iconButton, menuElement, {
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [
      offset(MENU_GAP),
      flip({
        fallbackPlacements: ['top-start', 'bottom-end', 'top-end'],
        padding: VIEWPORT_PADDING,
      }),
      shift({ padding: VIEWPORT_PADDING, crossAxis: true }),
    ],
  });

  menuElement.style.left = `${String(result.x)}px`;
  menuElement.style.top = `${String(result.y)}px`;

  return { x: result.x, y: result.y };
}

/**
 * Positions the result popover anchored to the icon button.
 * @param iconButton - The icon button element
 * @param popoverElement - The popover content element
 * @returns Positioning coordinates and metadata
 */
export async function positionResultPopover(
  iconButton: HTMLElement,
  popoverElement: HTMLElement,
): Promise<{ x: number; y: number }> {
  const result = await computePosition(iconButton, popoverElement, {
    placement: 'bottom-end',
    strategy: 'fixed',
    middleware: [
      offset(MENU_GAP),
      flip({
        fallbackPlacements: ['top-end', 'bottom-start', 'top-start'],
        padding: VIEWPORT_PADDING,
      }),
      shift({ padding: VIEWPORT_PADDING, crossAxis: true }),
      size({
        padding: VIEWPORT_PADDING,
        apply({ availableHeight, elements }) {
          const naturalHeight = elements.floating.scrollHeight;
          const constrained = naturalHeight > availableHeight;
          elements.floating.style.maxHeight = constrained
            ? `${String(Math.max(0, availableHeight))}px`
            : '';
          elements.floating.style.overflowY = constrained ? 'auto' : 'visible';
        },
      }),
    ],
  });

  popoverElement.style.left = `${String(result.x)}px`;
  popoverElement.style.top = `${String(result.y)}px`;

  return { x: result.x, y: result.y };
}
