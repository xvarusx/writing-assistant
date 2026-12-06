import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './a11y.ts';
import { openStory, readMetrics, readMetricsByText } from './read.ts';

/**
 * Radix Tabs activates on mousedown, so interactions use a real mouse click
 * at the element's coordinates instead of a synthetic `element.click()`.
 */
async function clickInShadow(page: Page, selector: string): Promise<void> {
  const point = await page.evaluate((sel) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
    const element = root?.querySelector<HTMLElement>(sel);
    if (!element) {
      throw new Error(`Element "${sel}" not found`);
    }
    const rect = element.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, selector);
  await page.mouse.click(point.x, point.y);
}

async function shadowText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
    return root?.textContent ?? '';
  });
}

test.describe('Screens / Toolbar Popup', () => {
  test('is 320 wide, radius 12, with a 16px inset and a 28px logo', async ({ page }) => {
    await openStory(page, 'screens-toolbar-popup--connected');
    const popup = await readMetrics(page, '[class*="w-[320px]"]');
    expect(popup.width).toBe(320);
    expect(popup.borderRadius).toBe('12px');
    expect(popup.paddingLeft).toBe('16px');
    expect(popup.paddingTop).toBe('14px');
    expect(popup.paddingBottom).toBe('14px');

    const logo = await readMetrics(page, 'header > span');
    expect(logo.width).toBe(28);
    expect(logo.height).toBe(28);
    expect(logo.borderRadius).toBe('8px');
    expect(logo.background).toBe('rgb(11, 110, 91)');

    const title = await readMetricsByText(page, 'Local Writer');
    expect(title.fontSize).toBe('14px');
    expect(title.fontWeight).toBe('600');

    const status = await readMetricsByText(page, 'Connected');
    expect(status.fontSize).toBe('11px');
    expect(status.color).toBe('rgb(21, 128, 61)');
  });

  test('status rows span the full 288px content width', async ({ page }) => {
    await openStory(page, 'screens-toolbar-popup--connected');
    const row = await readMetrics(page, '[data-slot=status-row]');
    expect(row.width).toBe(288);
    expect(row.height).toBe(36);
    expect(row.borderRadius).toBe('6px');

    const dot = await readMetrics(page, '[data-slot=status-row] > span');
    expect(dot.width).toBe(8);
    expect(dot.background).toBe('rgb(21, 128, 61)');

    const action = await readMetrics(page, 'button.bg-primary');
    expect(action.width).toBe(288);
    expect(action.height).toBe(36);
  });

  test('feature switches are 32 by 18 and toggle on click', async ({ page }) => {
    await openStory(page, 'screens-toolbar-popup--connected');
    const track = await readMetrics(page, '[role=switch]');
    expect(track.width).toBe(32);
    expect(track.height).toBe(18);

    const before = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelector('[role=switch]')?.getAttribute('aria-checked');
    });
    expect(before).toBe('true');

    await clickInShadow(page, '[role=switch]');
    const after = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelector('[role=switch]')?.getAttribute('aria-checked');
    });
    expect(after).toBe('false');
  });

  test('disconnected and connecting states use their own tone', async ({ page }) => {
    await openStory(page, 'screens-toolbar-popup--disconnected');
    const disconnected = await readMetricsByText(page, 'Disconnected');
    expect(disconnected.color).toBe('rgb(200, 30, 30)');

    await openStory(page, 'screens-toolbar-popup--connecting');
    const connecting = await readMetricsByText(page, 'Connecting…');
    expect(connecting.color).toBe('rgb(180, 83, 9)');
  });

  test('dark theme uses the dark popover and primary tokens', async ({ page }) => {
    await openStory(page, 'screens-toolbar-popup--connected', 'dark');
    const popup = await readMetrics(page, '[class*="w-[320px]"]');
    expect(popup.background).toBe('rgb(23, 23, 23)');
    const logo = await readMetrics(page, 'header > span');
    expect(logo.background).toBe('rgb(63, 184, 159)');
    const title = await readMetricsByText(page, 'Local Writer');
    expect(title.color).toBe('rgb(250, 250, 250)');
  });
});

test.describe('Screens / Settings', () => {
  test('is 560 wide, radius 12, with 20px padding and a 32px tab track', async ({ page }) => {
    await openStory(page, 'screens-settings--general');
    const screen = await readMetrics(page, '[class*="w-[560px]"]');
    expect(screen.width).toBe(560);
    expect(screen.borderRadius).toBe('12px');
    expect(screen.paddingLeft).toBe('20px');
    expect(screen.paddingTop).toBe('20px');

    const title = await readMetricsByText(page, 'Local Writer Settings');
    expect(title.fontSize).toBe('16px');
    expect(title.fontWeight).toBe('600');

    const list = await readMetrics(page, '[role=tablist]');
    expect(list.width).toBe(520);
    expect(list.height).toBe(32);
    expect(list.borderRadius).toBe('8px');

    const active = await readMetrics(page, '[role=tab][data-state=active]');
    expect(active.height).toBe(26);
    expect(active.width).toBeCloseTo(128.5, 0);
    expect(active.fontSize).toBe('12px');
  });

  test('language toggle group is 520 by 32', async ({ page }) => {
    await openStory(page, 'screens-settings--general');
    const group = await readMetrics(page, '[role=radiogroup][aria-label=Language]');
    expect(group.width).toBe(520);
    expect(group.height).toBe(32);
    expect(group.borderRadius).toBe('8px');

    const switches = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelectorAll('[role=switch]').length;
    });
    expect(switches).toBe(8);
  });

  test('model tab has 260px inputs and 240px sliders', async ({ page }) => {
    await openStory(page, 'screens-settings--model');
    const endpoint = await readMetrics(page, 'input[aria-label="Ollama endpoint"]');
    expect(endpoint.width).toBe(260);
    expect(endpoint.height).toBe(36);
    expect(endpoint.borderRadius).toBe('6px');

    const slider = await readMetrics(page, '[role=slider]');
    expect(slider.width).toBe(16);
    expect(slider.height).toBe(16);

    const connection = await readMetrics(page, '[data-slot=status-row]');
    expect(connection.width).toBe(520);
    expect(connection.height).toBe(36);
  });

  test('sites tab lists a switch and a status badge per host', async ({ page }) => {
    await openStory(page, 'screens-settings--sites');
    const count = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelectorAll('[role=switch]').length;
    });
    expect(count).toBe(8);

    const active = await readMetricsByText(page, 'Active');
    expect(active.fontSize).toBe('12px');
    expect(active.color).toBe('rgb(21, 128, 61)');
    const paused = await readMetricsByText(page, 'Paused');
    expect(paused.color).toBe('rgb(107, 107, 107)');
  });

  test('dictionary chips are 28px tall and removable', async ({ page }) => {
    await openStory(page, 'screens-settings--dictionary');
    const chip = await readMetrics(page, 'span:has(> [aria-label="Remove Ollama"])');
    expect(chip.height).toBe(28);
    expect(chip.borderRadius).toBe('9999px');

    expect(await shadowText(page)).toContain('Ollama');
    await clickInShadow(page, '[aria-label="Remove Ollama"]');
    expect(await shadowText(page)).not.toContain('Remove Ollama');
  });

  test('tabs switch panels', async ({ page }) => {
    await openStory(page, 'screens-settings--general');
    expect(await shadowText(page)).toContain('Spelling & grammar');
    const point = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      const tab = [...(root?.querySelectorAll('[role=tab]') ?? [])].find(
        (candidate) => candidate.textContent === 'Sites',
      );
      if (!tab) {
        throw new Error('Sites tab not found');
      }
      const rect = tab.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(point.x, point.y);
    expect(await shadowText(page)).toContain('mail.google.com');
  });

  test('dark theme uses the dark card token', async ({ page }) => {
    await openStory(page, 'screens-settings--general', 'dark');
    const screen = await readMetrics(page, '[class*="w-[560px]"]');
    expect(screen.background).toBe('rgb(23, 23, 23)');
  });
});

test.describe('Screens / Field Popover', () => {
  test('correction shell is 360 wide with an 8px inset and 32px rows', async ({ page }) => {
    await openStory(page, 'screens-field-popover--correction');
    const shell = await readMetrics(page, '[class*="w-[360px]"]');
    expect(shell.width).toBe(360);
    expect(shell.borderRadius).toBe('12px');
    expect(shell.paddingLeft).toBe('8px');

    const row = await readMetrics(page, '[role=option]');
    expect(row.width).toBe(344);
    expect(row.height).toBe(32);
    expect(row.paddingLeft).toBe('10px');
  });

  test('suggestion popover is a 360px card with 16px padding', async ({ page }) => {
    await openStory(page, 'screens-field-popover--suggestion');
    // Target the popover shell (rounded-xl) not the inner card (rounded-lg)
    const popover = await readMetrics(page, '.rounded-xl.bg-popover');
    expect(popover.width).toBe(360);
    expect(popover.borderRadius).toBe('12px');
    expect(popover.paddingLeft).toBe('16px');

    const kind = await readMetricsByText(page, 'Improvement');
    expect(kind.color).toBe('rgb(11, 110, 91)');
  });

  test('generation popover has a 332px textarea', async ({ page }) => {
    await openStory(page, 'screens-field-popover--generation');
    const card = await readMetrics(page, '[class*="w-[360px]"]');
    expect(card.width).toBe(360);
    expect(card.paddingLeft).toBe('14px');

    const textarea = await readMetrics(page, 'textarea');
    expect(textarea.width).toBe(332);
    expect(textarea.height).toBe(68);
  });

  test('multi popover stacks two 336px cards with a 16px inset', async ({ page }) => {
    await openStory(page, 'screens-field-popover--multi');
    const shell = await readMetrics(page, '.rounded-xl.bg-popover');
    expect(shell.width).toBe(360);
    expect(shell.paddingLeft).toBe('16px');
    expect(shell.borderRadius).toBe('12px');

    const cards = await page.evaluate(() => {
      const roots =
        (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
      const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
      return root?.querySelectorAll('[class*="w-[336px]"]').length;
    });
    expect(cards).toBe(2);
  });
});

test.describe('Screens / In Page', () => {
  test('host frame is 720 wide with 40px padding and 14px text', async ({ page }) => {
    await openStory(page, 'screens-in-page--spelling');
    const frame = await readMetrics(page, '[class*="w-[720px]"]');
    expect(frame.width).toBe(720);
    expect(frame.paddingLeft).toBe('40px');
    expect(frame.paddingTop).toBe('40px');

    const paragraph = await readMetrics(page, 'p');
    expect(paragraph.fontSize).toBe('14px');

    const chip = await readMetrics(page, 'button');
    expect(chip.width).toBe(116);
    expect(chip.height).toBe(22);
  });

  test('hook screen renders a full-width generation card', async ({ page }) => {
    await openStory(page, 'screens-in-page--hook');
    const card = await readMetrics(page, 'textarea');
    expect(card.height).toBe(68);
    expect(card.width).toBe(612);
  });
});

test.describe('Screens accessibility', () => {
  const stories = [
    'screens-toolbar-popup--connected',
    'screens-toolbar-popup--disconnected',
    'screens-settings--general',
    'screens-settings--model',
    'screens-settings--sites',
    'screens-settings--dictionary',
    'screens-field-popover--correction',
    'screens-field-popover--suggestion',
    'screens-field-popover--generation',
    'screens-field-popover--multi',
    'screens-field-popover--empty',
    'screens-in-page--spelling',
    'screens-in-page--hook',
    'screens-in-page--mixed',
    'screens-in-context--gmail-compose',
    'screens-in-context--gmail-thread',
    'screens-in-context--git-hub-pr',
  ];

  for (const story of stories) {
    test(`${story} has no serious or critical violations`, async ({ page }) => {
      await openStory(page, story);
      await expectNoSeriousA11yViolations(page);
    });
  }

  for (const story of ['screens-toolbar-popup--connected', 'screens-settings--general']) {
    test(`${story} (dark) has no serious or critical violations`, async ({ page }) => {
      await openStory(page, story, 'dark');
      await expectNoSeriousA11yViolations(page);
    });
  }
});
