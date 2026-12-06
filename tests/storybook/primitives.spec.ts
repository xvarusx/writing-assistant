import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';

const BASE = '/iframe.html?id=';

interface Box {
  width: number;
  height: number;
}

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
    const root = (() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const found = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      if (!found) {
        throw new Error('No connected shadow root');
      }
      return found;
    })();
    const element = root.querySelector(sel);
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

async function readBox(page: Page, selector: string): Promise<Box> {
  const metrics = await read(page, selector);
  return { width: metrics.width, height: metrics.height };
}

test.describe('UI / Input', () => {
  test('default input is 36px tall with a 1px border and 12px padding', async ({ page }) => {
    await openStory(page, 'ui-input--default');
    const input = await read(page, 'input');
    expect(input.height).toBe(36);
    expect(input.paddingLeft).toBe('12px');
    expect(input.paddingRight).toBe('12px');
    expect(input.borderRadius).toBe('6px');
    expect(input.borderWidth).toBe('1px');
    expect(input.borderColor).toBe('rgb(229, 229, 229)');
    expect(input.background).toBe('rgb(255, 255, 255)');
    expect(input.fontSize).toBe('13px');
    expect(input.fontWeight).toBe('400');
  });

  test('focused input draws the 3px ring', async ({ page }) => {
    await openStory(page, 'ui-input--focused');
    const input = await read(page, 'input');
    expect(input.boxShadow).toContain('3px');
    expect(input.boxShadow).toContain('11, 110, 91');
  });

  test('disabled and error states are exposed', async ({ page }) => {
    await openStory(page, 'ui-input--disabled');
    const disabled = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      const input = root?.querySelector('input');
      return input ? { disabled: input.disabled, opacity: getComputedStyle(input).opacity } : null;
    });
    expect(disabled).toEqual({ disabled: true, opacity: '0.5' });

    await openStory(page, 'ui-input--error');
    const error = await read(page, 'input');
    expect(error.borderColor).toBe('rgb(200, 30, 30)');
  });
});

test.describe('UI / Textarea', () => {
  test('is 68px tall with a 6px radius and 13px text', async ({ page }) => {
    await openStory(page, 'ui-textarea--default');
    const textarea = await read(page, 'textarea');
    expect(textarea.height).toBe(68);
    expect(textarea.borderRadius).toBe('6px');
    expect(textarea.paddingLeft).toBe('12px');
    expect(textarea.fontSize).toBe('13px');
    expect(textarea.lineHeight).toBe('19.5px');
  });
});

test.describe('UI / Switch', () => {
  test('is a 32 by 18 track with a 14px thumb', async ({ page }) => {
    await openStory(page, 'ui-switch--on');
    const track = await read(page, '[role=switch]');
    expect(track.width).toBe(32);
    expect(track.height).toBe(18);
    expect(track.borderRadius).toBe('9999px');
    expect(track.background).toBe('rgb(11, 110, 91)');
    const thumb = await readBox(page, '[role=switch] > span');
    expect(thumb.width).toBe(14);
    expect(thumb.height).toBe(14);
  });

  test('off uses the input token', async ({ page }) => {
    await openStory(page, 'ui-switch--off');
    const track = await read(page, '[role=switch]');
    expect(track.background).toBe('rgb(229, 229, 229)');
  });

  test('disabled is inert', async ({ page }) => {
    await openStory(page, 'ui-switch--disabled');
    const state = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      const element = root?.querySelector('[role=switch]');
      return element
        ? { disabled: element.hasAttribute('disabled'), opacity: getComputedStyle(element).opacity }
        : null;
    });
    expect(state).toEqual({ disabled: true, opacity: '0.5' });
  });
});

test.describe('UI / Checkbox', () => {
  test('checked checkbox is 16 by 16 with a 4px radius', async ({ page }) => {
    await openStory(page, 'ui-checkbox--checked');
    const box = await read(page, '[role=checkbox]');
    expect(box.width).toBe(16);
    expect(box.height).toBe(16);
    expect(box.borderRadius).toBe('4px');
    expect(box.background).toBe('rgb(11, 110, 91)');
    expect(box.color).toBe('rgb(255, 255, 255)');
  });

  test('unchecked checkbox is bordered', async ({ page }) => {
    await openStory(page, 'ui-checkbox--unchecked');
    const box = await read(page, '[role=checkbox]');
    expect(box.background).toBe('rgb(255, 255, 255)');
    expect(box.borderColor).toBe('rgb(229, 229, 229)');
  });
});

test.describe('UI / Radio Group', () => {
  test('selected radio is 16 by 16 with a 6px dot', async ({ page }) => {
    await openStory(page, 'ui-radio-group--selected');
    const radio = await read(page, '[role=radio][data-state=checked]');
    expect(radio.width).toBe(16);
    expect(radio.height).toBe(16);
    expect(radio.borderRadius).toBe('9999px');
    expect(radio.borderColor).toBe('rgb(11, 110, 91)');
    const dot = await readBox(page, '[role=radio][data-state=checked] span span');
    expect(dot.width).toBe(6);
    expect(dot.height).toBe(6);
  });
});

test.describe('UI / Tabs', () => {
  test('track is 32px and the active trigger is 26px', async ({ page }) => {
    await openStory(page, 'ui-tabs--active');
    const list = await read(page, '[role=tablist]');
    expect(list.height).toBe(32);
    expect(list.borderRadius).toBe('8px');
    expect(list.background).toBe('rgb(245, 245, 245)');

    const active = await read(page, '[role=tab][data-state=active]');
    expect(active.height).toBe(26);
    expect(active.borderRadius).toBe('6px');
    expect(active.background).toBe('rgb(255, 255, 255)');
    expect(active.fontSize).toBe('12px');
    expect(active.fontWeight).toBe('500');

    const inactive = await read(page, '[role=tab][data-state=inactive]');
    expect(inactive.color).toBe('rgb(107, 107, 107)');
  });
});

test.describe('UI / Toggle Group', () => {
  test('active item matches the tabs geometry', async ({ page }) => {
    await openStory(page, 'ui-toggle-group--active');
    const active = await read(page, '[data-state=on]');
    expect(active.height).toBe(26);
    expect(active.borderRadius).toBe('6px');
    expect(active.background).toBe('rgb(255, 255, 255)');
    expect(active.fontSize).toBe('12px');
  });
});

test.describe('UI / Slider', () => {
  test('has a 16px thumb and a 60% value', async ({ page }) => {
    await openStory(page, 'ui-slider--default');
    const thumb = await read(page, '[role=slider]');
    expect(thumb.width).toBe(16);
    expect(thumb.height).toBe(16);
    expect(thumb.borderRadius).toBe('9999px');
    const value = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelector('[role=slider]')?.getAttribute('aria-valuenow');
    });
    expect(value).toBe('60');
  });
});

test.describe('UI / Separator, Skeleton, Kbd', () => {
  test('separator is a 1px border line', async ({ page }) => {
    await openStory(page, 'ui-separator--horizontal');
    const separator = await read(page, '[data-orientation=horizontal]');
    expect(separator.height).toBe(1);
    expect(separator.background).toBe('rgb(229, 229, 229)');
  });

  test('skeleton is 10px tall with a 6px radius', async ({ page }) => {
    await openStory(page, 'ui-skeleton--line');
    const skeleton = await read(page, '.bg-muted');
    expect(skeleton.height).toBe(10);
    expect(skeleton.borderRadius).toBe('6px');
    expect(skeleton.background).toBe('rgb(245, 245, 245)');
  });

  test('kbd is 20px tall with 7px padding and mono 11px', async ({ page }) => {
    await openStory(page, 'ui-kbd--single');
    const kbd = await read(page, 'kbd');
    expect(kbd.height).toBe(20);
    expect(kbd.borderRadius).toBe('4px');
    expect(kbd.paddingLeft).toBe('7px');
    expect(kbd.fontSize).toBe('11px');
    expect(kbd.fontFamily).toContain('Fira Mono');
  });
});

test.describe('UI / Card', () => {
  test('card is radius 10 with 16px padding, title 13/600, description 12/400', async ({
    page,
  }) => {
    await openStory(page, 'ui-card--default');
    const card = await read(page, '[class*="rounded-lg"]');
    expect(card.borderRadius).toBe('10px');
    expect(card.borderWidth).toBe('1px');
    expect(card.borderColor).toBe('rgb(229, 229, 229)');
    expect(card.background).toBe('rgb(255, 255, 255)');

    const title = await read(page, '[class*="rounded-lg"] .text-sm');
    expect(title.fontSize).toBe('13px');
    expect(title.fontWeight).toBe('600');

    const description = await read(page, '[class*="rounded-lg"] .text-12');
    expect(description.fontSize).toBe('12px');
    expect(description.color).toBe('rgb(107, 107, 107)');
  });
});

test.describe('UI / Alert', () => {
  test('destructive alert is radius 8 with 14px padding', async ({ page }) => {
    await openStory(page, 'ui-alert--destructive');
    const alert = await read(page, '[role=alert]');
    expect(alert.borderRadius).toBe('8px');
    expect(alert.paddingLeft).toBe('14px');
    expect(alert.paddingTop).toBe('14px');
    expect(alert.background).toBe('rgb(251, 237, 237)');

    const title = await read(page, '[role=alert] h5');
    expect(title.fontSize).toBe('13px');
    expect(title.fontWeight).toBe('600');
  });
});

test.describe('UI / Tooltip', () => {
  test('tooltip is 26px tall with 9px padding and inverse colours', async ({ page }) => {
    await openStory(page, 'ui-tooltip--default');
    const tooltip = await read(page, '[role=tooltip]');
    expect(tooltip.height).toBe(26);
    expect(tooltip.borderRadius).toBe('6px');
    expect(tooltip.paddingLeft).toBe('9px');
    expect(tooltip.background).toBe('rgb(10, 10, 10)');
    expect(tooltip.color).toBe('rgb(255, 255, 255)');
    expect(tooltip.fontSize).toBe('12px');
  });
});

test.describe('UI / Select', () => {
  test('trigger is 36px tall and the listbox is radius 10', async ({ page }) => {
    await openStory(page, 'ui-select--open');
    const trigger = await read(page, '[role=combobox]');
    expect(trigger.height).toBe(36);
    expect(trigger.borderRadius).toBe('6px');
    expect(trigger.paddingLeft).toBe('12px');

    const listbox = await read(page, '[role=listbox]');
    expect(listbox.borderRadius).toBe('10px');
    expect(listbox.borderColor).toBe('rgb(229, 229, 229)');

    const option = await read(page, '[role=option]');
    expect(option.height).toBe(32);
    expect(option.borderRadius).toBe('6px');
  });
});

test.describe('UI / Dropdown Menu', () => {
  test('menu is 230px wide with 32px rows', async ({ page }) => {
    await openStory(page, 'ui-dropdown-menu--open');
    const menu = await read(page, '[role=menu]');
    expect(menu.width).toBe(230);
    expect(menu.borderRadius).toBe('10px');
    expect(menu.borderColor).toBe('rgb(229, 229, 229)');

    const item = await read(page, '[role=menuitem]');
    expect(item.height).toBe(32);
    expect(item.borderRadius).toBe('6px');
    expect(item.fontSize).toBe('13px');
  });
});

test.describe('UI / Toast', () => {
  test('toast is 320px wide with a 10px radius', async ({ page }) => {
    await openStory(page, 'ui-toast--with-action');
    await page.waitForFunction(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      return roots.some(
        (root) => root.host.isConnected && root.querySelector('[data-sonner-toast]'),
      );
    });
    const toast = await read(page, '[data-sonner-toast]');
    expect(toast.width).toBe(320);
    expect(toast.borderRadius).toBe('10px');
    expect(toast.borderColor).toBe('rgb(229, 229, 229)');
    expect(toast.height).toBeGreaterThanOrEqual(64);
  });
});

test.describe('UI / Command', () => {
  test('command rows are 32px tall', async ({ page }) => {
    await openStory(page, 'ui-command--filtering');
    const input = await read(page, '[cmdk-input]');
    expect(input.height).toBe(40);
    const item = await read(page, '[cmdk-item]');
    expect(item.height).toBe(32);
    expect(item.borderRadius).toBe('6px');
  });
});

test.describe('Accessibility', () => {
  const stories = [
    'ui-input--default',
    'ui-textarea--default',
    'ui-switch--on',
    'ui-checkbox--checked',
    'ui-radio-group--selected',
    'ui-tabs--active',
    'ui-toggle-group--active',
    'ui-slider--default',
    'ui-card--with-status',
    'ui-alert--destructive',
    'ui-tooltip--default',
    'ui-select--open',
    'ui-dropdown-menu--open',
    'ui-command--filtering',
  ];

  for (const story of stories) {
    test(`${story} has no serious or critical violations`, async ({ page }) => {
      await openStory(page, story);
      await expectNoSeriousA11yViolations(page);
    });
  }
});
