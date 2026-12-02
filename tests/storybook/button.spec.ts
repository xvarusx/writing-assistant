import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';

const BASE = '/iframe.html?id=ui-button--';

interface ButtonMetrics {
  width: string;
  height: string;
  paddingLeft: string;
  paddingRight: string;
  borderRadius: string;
  fontSize: string;
  fontWeight: string;
  gap: string;
  background: string;
  color: string;
  borderWidth: string;
  borderColor: string;
  opacity: string;
  ariaBusy: string | null;
  disabled: boolean;
}

async function openStory(page: Page, story: string): Promise<void> {
  await page.goto(`${BASE}${story}&viewMode=story&globals=theme:light`, {
    waitUntil: 'networkidle',
  });
}

async function readButton(page: Page, label: string): Promise<ButtonMetrics> {
  await page.waitForFunction((text) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    return roots.some(
      (root) =>
        root.host.isConnected &&
        [...root.querySelectorAll('button')].some((button) =>
          button.textContent?.includes(text),
        ),
    );
  }, label);

  return page.evaluate((text) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.find(
      (candidate) =>
        candidate.host.isConnected &&
        [...candidate.querySelectorAll('button')].some((button) =>
          button.textContent?.includes(text),
        ),
    );
    const button = root
      ? [...root.querySelectorAll('button')].find((candidate) =>
          candidate.textContent?.includes(text),
        )
      : undefined;
    if (!button) {
      throw new Error(`Button "${text}" not found`);
    }
    const styles = getComputedStyle(button);
    return {
      width: styles.width,
      height: styles.height,
      paddingLeft: styles.paddingLeft,
      paddingRight: styles.paddingRight,
      borderRadius: styles.borderRadius,
      fontSize: styles.fontSize,
      fontWeight: styles.fontWeight,
      gap: styles.gap,
      background: styles.backgroundColor,
      color: styles.color,
      borderWidth: styles.borderWidth,
      borderColor: styles.borderColor,
      opacity: styles.opacity,
      ariaBusy: button.getAttribute('aria-busy'),
      disabled: button.disabled,
    };
  }, label);
}

test.describe('UI / Button', () => {
  test('primary matches the Penpot measurements', async ({ page }) => {
    await openStory(page, 'primary');
    const metrics = await readButton(page, 'Replace');
    expect(metrics.height).toBe('36px');
    expect(metrics.paddingLeft).toBe('12px');
    expect(metrics.paddingRight).toBe('12px');
    expect(metrics.borderRadius).toBe('6px');
    expect(metrics.fontSize).toBe('13px');
    expect(metrics.fontWeight).toBe('500');
    expect(metrics.gap).toBe('8px');
    expect(metrics.background).toBe('rgb(11, 110, 91)');
    expect(metrics.color).toBe('rgb(255, 255, 255)');
  });

  test('secondary and destructive use their token colours', async ({ page }) => {
    await openStory(page, 'secondary');
    const secondary = await readButton(page, 'Try again');
    expect(secondary.background).toBe('rgb(245, 245, 245)');
    expect(secondary.color).toBe('rgb(23, 23, 23)');

    await openStory(page, 'destructive');
    const destructive = await readButton(page, 'Delete');
    expect(destructive.background).toBe('rgb(200, 30, 30)');
    expect(destructive.color).toBe('rgb(255, 255, 255)');
  });

  test('outline has a 1px border, ghost does not', async ({ page }) => {
    await openStory(page, 'outline');
    const outline = await readButton(page, 'Dismiss');
    expect(outline.borderWidth).toBe('1px');
    expect(outline.borderColor).toBe('rgb(229, 229, 229)');
    expect(outline.background).toBe('rgba(0, 0, 0, 0)');

    await openStory(page, 'ghost');
    const ghost = await readButton(page, 'Ignore');
    expect(ghost.borderWidth).toBe('0px');
    expect(ghost.background).toBe('rgba(0, 0, 0, 0)');
  });

  test('small is 32px tall with 12px text', async ({ page }) => {
    await openStory(page, 'small');
    const metrics = await readButton(page, 'Small');
    expect(metrics.height).toBe('32px');
    expect(metrics.fontSize).toBe('12px');
  });

  test('icon button is 36 by 36', async ({ page }) => {
    await openStory(page, 'icon');
    await page.waitForFunction(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      return roots.some(
        (root) => root.host.isConnected && root.querySelector('button[aria-label="Add"]'),
      );
    });
    const size = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.find(
        (candidate) =>
          candidate.host.isConnected && candidate.querySelector('button[aria-label="Add"]'),
      );
      const button = root?.querySelector('button[aria-label="Add"]');
      if (!button) {
        throw new Error('Icon button not found');
      }
      const styles = getComputedStyle(button);
      return { width: styles.width, height: styles.height };
    });
    expect(size).toEqual({ width: '36px', height: '36px' });
  });

  test('all variants have no serious or critical a11y violations', async ({ page }) => {
    await openStory(page, 'all-variants');
    await expectNoSeriousA11yViolations(page);
  });

  test('disabled and loading states are inert', async ({ page }) => {
    await openStory(page, 'disabled');
    const disabled = await readButton(page, 'Disabled');
    expect(disabled.disabled).toBe(true);
    expect(disabled.opacity).toBe('0.5');

    await openStory(page, 'loading');
    const loading = await readButton(page, 'Thinking');
    expect(loading.disabled).toBe(true);
    expect(loading.ariaBusy).toBe('true');
  });
});
