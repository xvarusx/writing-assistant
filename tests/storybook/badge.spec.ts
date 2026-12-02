import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { openStory, readInlineFlexByText } from './read.ts';

const BADGE = 'ui-badge--';
const FIELD_BADGE = 'extension-field-badge--';

test.describe('UI / Badge', () => {
  test('translation badge matches the Penpot measurements', async ({ page }) => {
    await openStory(page, `${BADGE}translation`);
    const badge = await readInlineFlexByText(page, 'Translation');
    expect(badge.height).toBe('20px');
    expect(badge.paddingLeft).toBe('8px');
    expect(badge.paddingRight).toBe('8px');
    expect(badge.paddingTop).toBe('2px');
    expect(badge.paddingBottom).toBe('2px');
    expect(badge.borderRadius).toBe('9999px');
    expect(badge.fontSize).toBe('12px');
    expect(badge.fontWeight).toBe('500');
    expect(badge.lineHeight).toBe('16px');
    expect(badge.gap).toBe('4px');
    expect(badge.background).toBe('rgb(238, 243, 253)');
    expect(badge.color).toBe('rgb(37, 99, 235)');
  });

  test('every colour variant uses its feature token', async ({ page }) => {
    const cases = [
      ['improvement', 'Improvement', 'rgb(231, 241, 239)', 'rgb(11, 110, 91)'],
      ['generation', 'Generate', 'rgb(243, 237, 253)', 'rgb(124, 58, 237)'],
      ['destructive', '3 issues', 'rgb(251, 237, 237)', 'rgb(200, 30, 30)'],
      ['success', 'Connected', 'rgb(232, 242, 236)', 'rgb(21, 128, 61)'],
      ['muted', 'Whole field', 'rgb(245, 245, 245)', 'rgb(107, 107, 107)'],
    ] as const;

    for (const [story, label, background, color] of cases) {
      await openStory(page, `${BADGE}${story}`);
      const badge = await readInlineFlexByText(page, label);
      expect(badge.background).toBe(background);
      expect(badge.color).toBe(color);
      expect(badge.height).toBe('20px');
      expect(badge.paddingLeft).toBe('8px');
    }
  });

  test('outline badge uses an inset ring instead of a layout border', async ({ page }) => {
    await openStory(page, `${BADGE}outline`);
    const badge = await readInlineFlexByText(page, 'Outline');
    expect(badge.background).toBe('rgba(0, 0, 0, 0)');
    expect(badge.color).toBe('rgb(107, 107, 107)');
    expect(badge.boxShadow).toContain('inset');
    expect(badge.height).toBe('20px');
  });

  test('all variants have no serious or critical a11y violations', async ({ page }) => {
    await openStory(page, `${BADGE}all-variants`);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('Extension / Field Badge', () => {
  test('translation field badge has a 6px dot with a 4px gap', async ({ page }) => {
    await openStory(page, `${FIELD_BADGE}translation`);
    const badge = await readInlineFlexByText(page, 'Translation');
    expect(badge.height).toBe('20px');
    expect(badge.paddingLeft).toBe('8px');
    expect(badge.paddingRight).toBe('8px');
    expect(badge.borderRadius).toBe('9999px');
    expect(badge.fontSize).toBe('12px');
    expect(badge.fontWeight).toBe('500');
    expect(badge.lineHeight).toBe('16px');
    expect(badge.gap).toBe('4px');
    expect(badge.background).toBe('rgb(238, 243, 253)');
    expect(badge.color).toBe('rgb(37, 99, 235)');

    expect(badge.dot).not.toBeNull();
    expect(badge.dot?.width).toBeCloseTo(6, 1);
    expect(badge.dot?.height).toBeCloseTo(6, 1);
    expect(badge.label).not.toBeNull();
    const gap = (badge.label?.left ?? 0) - (badge.dot?.right ?? 0);
    expect(gap).toBeGreaterThanOrEqual(3.5);
    expect(gap).toBeLessThanOrEqual(4.5);
  });

  test('issues, generate, connected and suggestion tones use their tokens', async ({ page }) => {
    const cases = [
      ['issues', '2 issues', 'rgb(251, 237, 237)', 'rgb(200, 30, 30)'],
      ['generate', 'Generate', 'rgb(243, 237, 253)', 'rgb(124, 58, 237)'],
      ['connected', 'Connected', 'rgb(232, 242, 236)', 'rgb(21, 128, 61)'],
      ['suggestion', '1 suggestion', 'rgb(231, 241, 239)', 'rgb(11, 110, 91)'],
    ] as const;

    for (const [story, label, background, color] of cases) {
      await openStory(page, `${FIELD_BADGE}${story}`);
      const badge = await readInlineFlexByText(page, label);
      expect(badge.background).toBe(background);
      expect(badge.color).toBe(color);
      expect(badge.dot?.width).toBeCloseTo(6, 1);
    }
  });

  test('all variants have no serious or critical a11y violations', async ({ page }) => {
    await openStory(page, `${FIELD_BADGE}all-variants`);
    await expectNoSeriousA11yViolations(page);
  });
});
