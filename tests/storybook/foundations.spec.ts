import { expect, test, type Page } from '@playwright/test';

const STORY = 'foundations-color-palette--semantic';

function storyUrl(theme: 'light' | 'dark'): string {
  return `/iframe.html?id=${STORY}&viewMode=story&globals=theme:${theme}`;
}

interface SurfaceSnapshot {
  roots: number;
  hostTheme: string | null;
  background: string;
  foreground: string;
  fontFamily: string;
}

async function readSurface(page: Page): Promise<SurfaceSnapshot> {
  await page.waitForFunction(() => {
    const roots = (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] })
      .__LW_SHADOW_ROOTS__;
    return (roots?.length ?? 0) > 0;
  });

  return page.evaluate(() => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots[roots.length - 1];
    if (!root) {
      throw new Error('No shadow root exposed for testing');
    }
    const surface = root.querySelector('.bg-background');
    if (!surface) {
      throw new Error('Shadow surface not found');
    }
    const styles = getComputedStyle(surface);
    return {
      roots: roots.length,
      hostTheme: root.host.getAttribute('data-theme'),
      background: styles.backgroundColor,
      foreground: styles.color,
      fontFamily: styles.fontFamily,
    };
  });
}

test.describe('Foundations / Color Palette', () => {
  test('renders the light and dark token sets inside a closed shadow root', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('pageerror', (error) => {
      errors.push(String(error));
    });

    await page.goto(storyUrl('light'));
    const light = await readSurface(page);
    expect(light.roots).toBeGreaterThan(0);
    expect(light.hostTheme).toBe('light');
    expect(light.background).toBe('rgb(255, 255, 255)');
    expect(light.foreground).toBe('rgb(10, 10, 10)');
    expect(light.fontFamily).toContain('Inter');

    await page.goto(storyUrl('dark'));
    const dark = await readSurface(page);
    expect(dark.hostTheme).toBe('dark');
    expect(dark.background).toBe('rgb(10, 10, 10)');
    expect(dark.foreground).toBe('rgb(250, 250, 250)');

    expect(errors).toEqual([]);
  });
});
