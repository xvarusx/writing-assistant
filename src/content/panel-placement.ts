/**
 * Pure viewport-aware panel placement policy.
 *
 * Given a field rectangle, a measured panel size, and the viewport, this module
 * computes where the panel should be placed so it never overflows the viewport
 * when a valid placement exists. It supports a sticky side so the chosen
 * above/below side remains stable while the panel is open.
 */

export type PlacementSide = 'above' | 'below';

export interface PanelGeometry {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PanelSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface PanelPlacementInput {
  fieldRect: PanelGeometry;
  panelSize: PanelSize;
  viewport: ViewportSize;
  stickySide?: PlacementSide | null;
}

export interface PanelPlacement {
  side: PlacementSide;
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  constrained: boolean;
}

/** Space between field and panel. */
export const PANEL_GAP = 8;

/** Minimum space between panel and viewport edge. */
export const VIEWPORT_PADDING = 10;

/** Design width before viewport clamping. */
export const PANEL_PREFERRED_WIDTH = 360;

/** Below this per-side space, fall back to the viewport itself. */
export const PANEL_MIN_VISIBLE_HEIGHT = 96;

/**
 * Compute the panel placement.
 *
 * @param input - Field rect, panel size, viewport size, and optional sticky side.
 * @returns The resolved placement with coordinates, size, and constraint flag.
 */
export function computePanelPlacement(input: PanelPlacementInput): PanelPlacement {
  const { fieldRect, panelSize, viewport, stickySide = null } = input;

  // ---- Width --------------------------------------------------------------
  const naturalWidth = panelSize.width > 0 ? panelSize.width : PANEL_PREFERRED_WIDTH;
  const maxWidth = Math.max(0, viewport.width - 2 * VIEWPORT_PADDING);
  const width = Math.min(naturalWidth, maxWidth);

  // ---- Horizontal anchor --------------------------------------------------
  // Right-align to field's right edge, then clamp into padded viewport.
  let left = fieldRect.right - width;
  const minLeft = VIEWPORT_PADDING;
  const maxLeft = viewport.width - VIEWPORT_PADDING - width;
  if (left < minLeft) left = minLeft;
  if (left > maxLeft) left = maxLeft;

  // ---- Visible field bounds (clamped to viewport) -------------------------
  const visibleTop = Math.max(
    VIEWPORT_PADDING,
    Math.min(fieldRect.top, viewport.height - VIEWPORT_PADDING),
  );
  const visibleBottom = Math.max(
    VIEWPORT_PADDING,
    Math.min(fieldRect.bottom, viewport.height - VIEWPORT_PADDING),
  );

  // ---- Preferred side from midpoint ---------------------------------------
  const fieldCenterY = (fieldRect.top + fieldRect.bottom) / 2;
  const viewportMidY = viewport.height / 2;
  const preferredSide: PlacementSide = fieldCenterY < viewportMidY ? 'below' : 'above';

  // ---- Sticky side overrides preference -----------------------------------
  const chosenSide = stickySide ?? preferredSide;

  // ---- Usable space on each side ------------------------------------------
  const spaceAbove = Math.max(0, visibleTop - PANEL_GAP - VIEWPORT_PADDING);
  const spaceBelow = Math.max(0, viewport.height - VIEWPORT_PADDING - visibleBottom - PANEL_GAP);

  const chosenSpace = chosenSide === 'above' ? spaceAbove : spaceBelow;
  const oppositeSide: PlacementSide = chosenSide === 'above' ? 'below' : 'above';
  const oppositeSpace = oppositeSide === 'above' ? spaceAbove : spaceBelow;

  const naturalHeight = Math.max(0, panelSize.height);
  const isUnmeasured = panelSize.height <= 0;

  // ---- Fit, flip, or constrain --------------------------------------------
  let side: PlacementSide;
  let maxHeight: number;
  let constrained = false;

  // When unmeasured, treat the panel as fitting on any side with positive space
  // so we get a usable maxHeight for it to grow into.
  const hasEnoughSpace = (space: number): boolean =>
    isUnmeasured
      ? space >= PANEL_MIN_VISIBLE_HEIGHT
      : space >= naturalHeight && space >= PANEL_MIN_VISIBLE_HEIGHT;

  if (hasEnoughSpace(chosenSpace)) {
    // Chosen side fits naturally.
    side = chosenSide;
    maxHeight = isUnmeasured ? chosenSpace : naturalHeight;
  } else if (hasEnoughSpace(oppositeSpace)) {
    // Flip to the opposite side.
    side = oppositeSide;
    maxHeight = isUnmeasured ? oppositeSpace : naturalHeight;
  } else {
    // Neither side fits the full panel. Use the side with more space,
    // constrain the height, and scroll internally.
    side = chosenSpace >= oppositeSpace ? chosenSide : oppositeSide;
    const available = side === 'above' ? spaceAbove : spaceBelow;
    // If even the preferred minimum is not available, fall back to the viewport.
    if (available < PANEL_MIN_VISIBLE_HEIGHT) {
      // Viewport fallback: pad top and bottom, let the panel fill the middle.
      maxHeight = Math.max(0, viewport.height - 2 * VIEWPORT_PADDING);
    } else {
      maxHeight = available;
    }
    constrained = naturalHeight > 0 && naturalHeight > maxHeight;
  }

  // ---- Vertical anchor ----------------------------------------------------
  let top: number;
  if (side === 'below') {
    // Below: top is just under the field's visible bottom + gap.
    top = visibleBottom + PANEL_GAP;
  } else {
    // Above: top is anchored by the panel's bottom to the field's visible top - gap.
    top = visibleTop - PANEL_GAP - maxHeight;
  }

  // Clamp top into padded viewport.
  const minTop = VIEWPORT_PADDING;
  const maxTop = viewport.height - VIEWPORT_PADDING - maxHeight;
  if (top < minTop) top = minTop;
  if (top > maxTop) top = maxTop;

  return { side, left, top, width, maxHeight, constrained };
}
