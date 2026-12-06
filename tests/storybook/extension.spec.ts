import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';

const BASE = '/iframe.html?id=';

interface Metrics {
  width: number;
  height: number;
  paddingLeft: string;
  paddingRight: string;
  paddingTop: string;
  paddingBottom: string;
  borderRadius: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  background: string;
  color: string;
  borderWidth: string;
  borderColor: string;
  boxShadow: string;
  fontFamily: string;
}

async function openStory(page: Page, storyId: string): Promise<void> {
  await page.goto(`${BASE}${storyId}&viewMode=story&globals=theme:light`, {
    waitUntil: 'networkidle',
  });
}

async function read(page: Page, selector: string): Promise<Metrics> {
  await page.waitForFunction((sel) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    return roots.some((root) => root.host.isConnected && root.querySelector(sel));
  }, selector);

  return page.evaluate((sel) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
    const element = root?.querySelector(sel);
    if (!element) {
      throw new Error(`Element "${sel}" not found`);
    }
    const styles = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
      paddingLeft: styles.paddingLeft,
      paddingRight: styles.paddingRight,
      paddingTop: styles.paddingTop,
      paddingBottom: styles.paddingBottom,
      borderRadius: styles.borderRadius,
      fontSize: styles.fontSize,
      fontWeight: styles.fontWeight,
      lineHeight: styles.lineHeight,
      background: styles.backgroundColor,
      color: styles.color,
      borderWidth: styles.borderWidth,
      borderColor: styles.borderColor,
      boxShadow: styles.boxShadow,
      fontFamily: styles.fontFamily,
    };
  }, selector);
}

async function readText(page: Page, text: string): Promise<Metrics> {
  const selector = await page.evaluate((needle) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
    if (!root) {
      throw new Error('No shadow root');
    }
    const element = [...root.querySelectorAll('*')].find(
      (candidate) => candidate.children.length === 0 && candidate.textContent.trim() === needle,
    );
    if (!element) {
      throw new Error(`Text "${needle}" not found`);
    }
    element.setAttribute('data-lw-probe', needle);
    return `[data-lw-probe="${needle}"]`;
  }, text);
  return read(page, selector);
}

test.describe('Extension / Status Row', () => {
  test('is 260 by 36 with an 8px dot and 13/12px text', async ({ page }) => {
    await openStory(page, 'extension-status-row--ok');
    const row = await read(page, 'button[class*="w-[260px]"]');
    expect(row.width).toBe(260);
    expect(row.height).toBe(36);
    expect(row.borderRadius).toBe('6px');
    expect(row.paddingLeft).toBe('10px');

    const dot = await read(page, 'button[class*="w-[260px]"] > span');
    expect(dot.width).toBe(8);
    expect(dot.height).toBe(8);
    expect(dot.background).toBe('rgb(21, 128, 61)');

    const label = await readText(page, 'Model');
    expect(label.fontSize).toBe('13px');
    expect(label.fontWeight).toBe('400');
    expect(label.color).toBe('rgb(10, 10, 10)');

    const value = await readText(page, 'qwen2.5:7b');
    expect(value.fontSize).toBe('12px');
    expect(value.color).toBe('rgb(107, 107, 107)');
  });

  test('tones map to their semantic dot colours', async ({ page }) => {
    await openStory(page, 'extension-status-row--all-tones');
    const dots = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return [
        ...(root?.querySelectorAll('button[class*="w-[260px]"] > span:first-child') ?? []),
      ].map((dot) => getComputedStyle(dot).backgroundColor);
    });
    expect(dots).toEqual([
      'rgb(21, 128, 61)',
      'rgb(107, 107, 107)',
      'rgb(180, 83, 9)',
      'rgb(200, 30, 30)',
    ]);
  });

  test('long values stay on one line', async ({ page }) => {
    await openStory(page, 'extension-status-row--long-value');
    const height = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      if (!root) {
        return null;
      }
      const value = [...root.querySelectorAll('span')].find((element) =>
        element.textContent.includes('Unreachable at'),
      );
      return value ? value.getBoundingClientRect().height : null;
    });
    expect(height).toBeLessThan(20);
  });
});

test.describe('Extension / Hook Chip', () => {
  test('is 116 by 22 with the generation tint', async ({ page }) => {
    await openStory(page, 'extension-hook-chip--default');
    const chip = await read(page, 'button');
    expect(chip.width).toBe(116);
    expect(chip.height).toBe(22);
    expect(chip.borderRadius).toBe('6px');
    expect(chip.paddingLeft).toBe('7px');
    expect(chip.background).toBe('rgb(243, 237, 253)');
    expect(chip.color).toBe('rgb(124, 58, 237)');

    const colon = await readText(page, ':::');
    expect(colon.fontFamily).toContain('Fira Mono');
    expect(colon.fontSize).toBe('11px');
    expect(colon.fontWeight).toBe('700');

    const label = await readText(page, 'Generate');
    expect(label.fontSize).toBe('12px');
    expect(label.fontWeight).toBe('500');
  });
});

test.describe('Extension / Suggestion Card', () => {
  test('is 336 wide with 20px padding and the translation tone', async ({ page }) => {
    await openStory(page, 'extension-suggestion-card--translation');
    const card = await read(page, '[class*="w-[336px]"]');
    expect(card.width).toBe(336);
    expect(card.borderRadius).toBe('10px');
    expect(card.boxShadow).toContain('rgb(229, 229, 229)');
    expect(card.boxShadow).toContain('inset');
    expect(card.paddingLeft).toBe('20px');
    expect(card.paddingTop).toBe('20px');

    const kind = await readText(page, 'Translation to English');
    expect(kind.fontSize).toBe('12px');
    expect(kind.fontWeight).toBe('600');
    expect(kind.color).toBe('rgb(37, 99, 235)');

    const original = await readText(
      page,
      'Merci pour ta réactivité, je relis le brouillon cet après-midi.',
    );
    expect(original.fontSize).toBe('12px');
    expect(original.color).toBe('rgb(107, 107, 107)');

    const suggestion = await readText(
      page,
      "Thanks for the quick turnaround — I'll review the draft this afternoon.",
    );
    expect(suggestion.fontSize).toBe('13px');
    expect(suggestion.fontWeight).toBe('400');
    expect(suggestion.lineHeight).toBe('19.5px');

    const replace = await readText(page, 'Replace');
    expect(replace.height).toBe(28);
    expect(replace.fontSize).toBe('12px');
    expect(replace.fontWeight).toBe('500');
  });

  test('kind tone changes with the variant', async ({ page }) => {
    await openStory(page, 'extension-suggestion-card--improvement');
    const improvement = await readText(page, 'Improvement');
    expect(improvement.color).toBe('rgb(11, 110, 91)');

    await openStory(page, 'extension-suggestion-card--generated');
    const generated = await readText(page, 'Generated draft');
    expect(generated.color).toBe('rgb(124, 58, 237)');
  });

  test('loading and error states expose status', async ({ page }) => {
    await openStory(page, 'extension-suggestion-card--loading');
    const busy = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelector('[aria-busy="true"]') !== null;
    });
    expect(busy).toBe(true);

    await openStory(page, 'extension-suggestion-card--error');
    const alert = await read(page, '[role=alert]');
    expect(alert.borderRadius).toBe('8px');
    expect(alert.background).toBe('rgb(251, 237, 237)');
  });
});

test.describe('Extension / Suggestion Popover', () => {
  test('is 360 wide with 16px padding and two stacked cards', async ({ page }) => {
    await openStory(page, 'extension-suggestion-popover--multi');
    const popover = await read(page, '[class*="w-[360px]"]');
    expect(popover.width).toBe(360);
    expect(popover.borderRadius).toBe('12px');
    expect(popover.paddingLeft).toBe('16px');
    expect(popover.paddingTop).toBe('16px');
    const cards = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelectorAll('[class*="w-[336px]"]').length;
    });
    expect(cards).toBe(2);
  });
});

test.describe('Extension / Correction Menu', () => {
  test('is 260 wide with a 40px header and 32px rows', async ({ page }) => {
    await openStory(page, 'extension-correction-menu--default');
    const menu = await read(page, '[class*="w-[260px]"]');
    expect(menu.width).toBe(260);
    expect(menu.borderRadius).toBe('10px');
    expect(menu.paddingLeft).toBe('4px');

    const row = await read(page, '[role=option]');
    expect(row.height).toBe(32);
    expect(row.borderRadius).toBe('6px');
    expect(row.fontSize).toBe('13px');
    expect(row.fontWeight).toBe('500');
    expect(row.background).toBe('rgb(245, 245, 245)');

    const second = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      const rows = [...(root?.querySelectorAll('[role=option]') ?? [])];
      const row2 = rows[1];
      return row2
        ? {
            weight: getComputedStyle(row2).fontWeight,
            background: getComputedStyle(row2).backgroundColor,
          }
        : null;
    });
    expect(second).toEqual({ weight: '400', background: 'rgba(0, 0, 0, 0)' });
  });

  test('active row follows the activeIndex prop', async ({ page }) => {
    await openStory(page, 'extension-correction-menu--second-active');
    const active = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return [...(root?.querySelectorAll('[role=option]') ?? [])].map((row) =>
        row.getAttribute('aria-selected'),
      );
    });
    expect(active).toEqual(['false', 'true', 'false']);
  });

  test('keyboard navigation moves the active row', async ({ page }) => {
    await openStory(page, 'extension-correction-menu--interactive');
    await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      const first = root?.querySelector<HTMLElement>('[role=option]');
      first?.focus();
    });
    await page.keyboard.press('ArrowDown');
    const selected = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return [...(root?.querySelectorAll('[role=option]') ?? [])].findIndex(
        (row) => row.getAttribute('aria-selected') === 'true',
      );
    });
    expect(selected).toBe(1);
  });
});

test.describe('Extension / Hook Card', () => {
  test('is 330 wide with 14px padding, a 68px textarea and 20px chips', async ({ page }) => {
    await openStory(page, 'extension-hook-card--idle');
    const card = await read(page, '[class*="w-[330px]"]');
    expect(card.width).toBe(330);
    expect(card.borderRadius).toBe('10px');
    expect(card.paddingLeft).toBe('14px');
    expect(card.paddingTop).toBe('14px');

    const textarea = await read(page, 'textarea');
    expect(textarea.height).toBe(68);
    expect(textarea.fontSize).toBe('12px');

    const chip = await read(page, '[aria-pressed]');
    expect(chip.height).toBe(20);
    expect(chip.borderRadius).toBe('9999px');
    expect(chip.fontSize).toBe('12px');

    const active = await read(page, '[aria-pressed=true]');
    expect(active.background).toBe('rgb(10, 10, 10)');
    expect(active.color).toBe('rgb(255, 255, 255)');

    const generate = await readText(page, 'Generate');
    expect(generate.height).toBe(28);
  });

  test('error state is announced', async ({ page }) => {
    await openStory(page, 'extension-hook-card--error');
    const error = await read(page, '[role=alert]');
    expect(error.color).toBe('rgb(200, 30, 30)');
    expect(error.fontSize).toBe('11px');
  });
});

test.describe('Extension accessibility', () => {
  const stories = [
    'extension-status-row--all-tones',
    'extension-hook-chip--default',
    'extension-suggestion-card--translation',
    'extension-suggestion-card--loading',
    'extension-suggestion-card--error',
    'extension-suggestion-popover--multi',
    'extension-correction-menu--default',
    'extension-hook-card--idle',
    'extension-hook-card--error',
  ];

  for (const story of stories) {
    test(`${story} has no serious or critical violations`, async ({ page }) => {
      await openStory(page, story);
      await expectNoSeriousA11yViolations(page);
    });
  }
});
