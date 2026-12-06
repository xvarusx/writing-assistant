// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  computePanelPlacement,
  VIEWPORT_PADDING,
  type PanelPlacementInput,
  type PanelPlacement,
} from '../../src/content/panel-placement.ts';

const padding = VIEWPORT_PADDING;

function makeInput(overrides: Partial<PanelPlacementInput> = {}): PanelPlacementInput {
  return {
    fieldRect: { top: 100, right: 900, bottom: 140, left: 300 },
    panelSize: { width: 360, height: 200 },
    viewport: { width: 1000, height: 800 },
    stickySide: null,
    ...overrides,
  };
}

function assertPlacement(result: PanelPlacement, expected: Partial<PanelPlacement>): void {
  for (const [key, value] of Object.entries(expected)) {
    expect(result[key as keyof PanelPlacement]).toBe(value);
  }
}

describe('computePanelPlacement', () => {
  describe('basic preferred-side logic', () => {
    it('prefers below when field center is above viewport midpoint', () => {
      const result = computePanelPlacement(makeInput());
      expect(result.side).toBe('below');
      assertPlacement(result, {
        left: 540,
        top: 148,
        width: 360,
        maxHeight: 200,
        constrained: false,
      });
    });

    it('prefers above when field center is at or below viewport midpoint', () => {
      const result = computePanelPlacement(
        makeInput({ fieldRect: { top: 600, right: 900, bottom: 640, left: 300 } }),
      );
      expect(result.side).toBe('above');
      assertPlacement(result, {
        left: 540,
        top: 392,
        width: 360,
        maxHeight: 200,
        constrained: false,
      });
    });

    it('exact midpoint prefers above', () => {
      // viewport 800 -> midpoint 400; field center = 400 -> at or below -> above
      const result = computePanelPlacement(
        makeInput({
          fieldRect: { top: 380, right: 900, bottom: 420, left: 300 },
          viewport: { width: 1000, height: 800 },
        }),
      );
      expect(result.side).toBe('above');
    });
  });

  describe('sticky side', () => {
    it('uses sticky side when it fits', () => {
      // viewport 800, field at top 300, bottom 340 -> spaceAbove = 300-8-10=282 >= 200
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 1000, height: 800 },
          fieldRect: { top: 300, right: 900, bottom: 340, left: 300 },
          stickySide: 'above',
        }),
      );
      expect(result.side).toBe('above');
      // top = visibleTop - gap - maxHeight = 300 - 8 - 200 = 92
      assertPlacement(result, { top: 92, maxHeight: 200, constrained: false });
    });

    it('flips from sticky when sticky side no longer fits but opposite does', () => {
      // viewport 400, field at top, sticky=above
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 800, height: 400 },
          fieldRect: { top: 100, right: 700, bottom: 140, left: 100 },
          stickySide: 'above',
        }),
      );
      // above space = 82 < 200; below space = 242 >= 200 -> flips to below
      expect(result.side).toBe('below');
      assertPlacement(result, { top: 148, maxHeight: 200, constrained: false });
    });

    it('sticky side persists when both fit', () => {
      // viewport 800, field at 300-340, spaceAbove=282, spaceBelow=442, both >= 200
      const result = computePanelPlacement(
        makeInput({
          fieldRect: { top: 300, right: 900, bottom: 340, left: 300 },
          stickySide: 'above',
        }),
      );
      expect(result.side).toBe('above');
    });
  });

  describe('horizontal alignment and clamping', () => {
    it('right-aligns to field right edge before clamping', () => {
      const result = computePanelPlacement(makeInput());
      assertPlacement(result, { left: 540 });
    });

    it('clamps left edge to viewport padding', () => {
      const result = computePanelPlacement(
        makeInput({ fieldRect: { top: 100, right: 200, bottom: 140, left: 20 } }),
      );
      assertPlacement(result, { left: padding });
    });

    it('clamps right edge to viewport padding', () => {
      const result = computePanelPlacement(
        makeInput({ fieldRect: { top: 100, right: 1000, bottom: 140, left: 600 } }),
      );
      assertPlacement(result, { left: 630 }); // 1000 - 10 - 360 = 630
    });

    it('shrinks width on narrow viewport', () => {
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 320, height: 720 },
          fieldRect: { top: 100, right: 300, bottom: 140, left: 20 },
        }),
      );
      assertPlacement(result, { left: padding, width: 300 }); // 320 - 2*10 = 300
    });
  });

  describe('neither side fits', () => {
    it('uses side with more space, constrains height, sets constrained flag', () => {
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 800, height: 300 },
          fieldRect: { top: 100, right: 700, bottom: 140, left: 100 },
          panelSize: { width: 360, height: 240 },
        }),
      );
      // spaceAbove = 82, spaceBelow = 142 -> below has more
      expect(result.side).toBe('below');
      assertPlacement(result, { top: 148, maxHeight: 142, constrained: true });
    });

    it('keeps chosen side on tie', () => {
      // Equal space above and below -> keep chosen (preferred below)
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 800, height: 300 },
          fieldRect: { top: 110, right: 700, bottom: 150, left: 100 }, // center 130, mid 150 -> below
          panelSize: { width: 360, height: 240 },
        }),
      );
      expect(result.side).toBe('below');
      expect(result.constrained).toBe(true);
    });
  });

  describe('unmeasured panel (height 0)', () => {
    it('uses available space as maxHeight so panel can grow', () => {
      const result = computePanelPlacement(makeInput({ panelSize: { width: 360, height: 0 } }));
      expect(result.side).toBe('below');
      // spaceBelow = 800 - 10 - 140 - 8 = 642
      assertPlacement(result, { top: 148, maxHeight: 642, constrained: false });
    });

    it('unmeasured panel with sticky side uses sticky side space', () => {
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 1000, height: 800 },
          fieldRect: { top: 300, right: 900, bottom: 340, left: 300 },
          panelSize: { width: 360, height: 0 },
          stickySide: 'above',
        }),
      );
      expect(result.side).toBe('above');
      // spaceAbove = 300 - 8 - 10 = 282
      assertPlacement(result, { top: 10, maxHeight: 282, constrained: false });
    });
  });

  describe('degenerate viewport / field offscreen', () => {
    it('falls back to viewport when both side spaces are below minimum', () => {
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 800, height: 200 },
          fieldRect: { top: 20, right: 700, bottom: 180, left: 100 },
        }),
      );
      // spaceAbove = 2, spaceBelow = 2, both < 96 -> viewport fallback
      expect(result.maxHeight).toBe(180); // 200 - 2*10
      expect(result.top).toBe(padding);
      expect(result.constrained).toBe(true);
    });

    it('clamps top when field is partially offscreen', () => {
      // Field top is -50 (scrolled up), bottom is 140
      const result = computePanelPlacement(
        makeInput({
          fieldRect: { top: -50, right: 900, bottom: 140, left: 300 },
        }),
      );
      // visibleTop is clamped to padding (10), spaceAbove = 0
      // spaceBelow = 800 - 10 - 140 - 8 = 642
      expect(result.side).toBe('below');
      assertPlacement(result, { top: 148 });
    });

    it('clamps top when field is partially offscreen below', () => {
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 1000, height: 800 },
          fieldRect: { top: 750, right: 900, bottom: 850, left: 300 },
        }),
      );
      // visibleTop = 750, visibleBottom = 790
      // preferred: center = 800, mid = 400 -> center >= mid -> above
      // spaceAbove = 750 - 8 - 10 = 732 >= 200 -> fits
      expect(result.side).toBe('above');
      // top = visibleTop - gap - maxHeight = 750 - 8 - 200 = 542
      assertPlacement(result, { top: 542, maxHeight: 200, constrained: false });
    });
  });

  describe('edge cases', () => {
    it('returns finite numbers, never NaN or negative width/height', () => {
      const result = computePanelPlacement(
        makeInput({
          viewport: { width: 0, height: 0 },
          fieldRect: { top: 0, right: 0, bottom: 0, left: 0 },
        }),
      );
      expect(Number.isFinite(result.left)).toBe(true);
      expect(Number.isFinite(result.top)).toBe(true);
      expect(Number.isFinite(result.width)).toBe(true);
      expect(Number.isFinite(result.maxHeight)).toBe(true);
      expect(result.width).toBeGreaterThanOrEqual(0);
      expect(result.maxHeight).toBeGreaterThanOrEqual(0);
    });

    it('does not mutate input', () => {
      const input = makeInput();
      const fieldRectCopy = { ...input.fieldRect };
      computePanelPlacement(input);
      expect(input.fieldRect).toEqual(fieldRectCopy);
    });

    it('gap and padding are applied consistently', () => {
      const result = computePanelPlacement(makeInput());
      // Below: top = field.bottom + gap = 140 + 8 = 148
      expect(result.top).toBe(148);
    });
  });
});
