import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  clickPanelSelector,
  findPanel,
  outerHtml,
  panelNodeBounds,
  panelComputedStyles,
  shadowText,
  waitForPanel,
} from './shadow.ts';

const MOCK_ENDPOINT = 'http://127.0.0.1:11435';

/** Points the real extension storage at the deterministic Ollama mock. */
async function useMockBackend(context: BrowserContext): Promise<void> {
  await patchStoredSettings(context, {
    ollamaEndpoint: MOCK_ENDPOINT,
    model: 'qwen2.5:7b',
    translationModel: 'qwen2.5:7b',
  });
}

/** Patch the split v2 settings areas the way the background store writes them. */
async function patchStoredSettings(
  context: BrowserContext,
  syncPatch: Record<string, unknown>,
  localPatch: Record<string, unknown> = {},
): Promise<void> {
  let [worker] = context.serviceWorkers();
  if (!worker) {
    worker = await context.waitForEvent('serviceworker');
  }
  await worker.evaluate(
    async ({ syncPatch, localPatch }) => {
      const storedSync = await chrome.storage.sync.get('settings.sync');
      const storedLocal = await chrome.storage.local.get('settings.local');
      const sync = (storedSync['settings.sync'] ?? {}) as Record<string, unknown>;
      const local = (storedLocal['settings.local'] ?? {}) as Record<string, unknown>;
      await chrome.storage.local.set({
        'settings.local': { ...local, ...localPatch },
      });
      await chrome.storage.sync.set({
        'settings.sync': { ...sync, ...syncPatch },
      });
    },
    { syncPatch, localPatch },
  );
}

async function openQuickActionsMenu(page: Page, fieldSelector: string): Promise<void> {
  await page.locator(fieldSelector).focus();
  const icon = page.locator('[data-lwa-icon="visible"]');
  await icon.waitFor({ state: 'attached', timeout: 10_000 });
  const box = await icon.boundingBox();
  if (!box) {
    throw new Error('Suggestion icon has no box');
  }
  // The icon lives in a closed shadow root, so click its coordinates.
  await page.mouse.click(box.x + 10, box.y + 10);
  const panel = await waitForPanel(page);
  expect(await outerHtml(panel)).toContain('Quick actions');
  await panel.session.detach();
}

async function waitForShadowText(page: Page, expected: string): Promise<string> {
  const deadline = Date.now() + 20_000;
  let text = '';
  while (Date.now() < deadline) {
    text = await shadowText(page);
    if (text.includes(expected)) {
      return text;
    }
    await page.waitForTimeout(200);
  }
  return text;
}

test.describe('Extension popup and options', () => {
  test('popup renders the Penpot toolbar against the mocked backend', async ({
    context,
    extensionId,
  }) => {
    await useMockBackend(context);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(String(error));
    });

    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(page.getByText('Local Writer', { exact: true })).toBeVisible();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('Local model', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Refresh connection' }).first()).toBeVisible();

    const logoBackground = await page
      .locator('header > span')
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(logoBackground).toBe('rgb(11, 110, 91)');

    await page.getByRole('tab', { name: 'Write Email' }).click();
    await expect(page.getByLabel('Your notes (one point per line)')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('options saves the Ollama endpoint through UPDATE_SETTINGS', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.getByRole('tab', { name: 'Model', exact: true }).click();

    const endpoint = page.locator('#endpoint');
    await endpoint.fill(MOCK_ENDPOINT);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible({ timeout: 10_000 });

    await page.reload();
    await page.getByRole('tab', { name: 'Model', exact: true }).click();
    await expect(page.locator('#endpoint')).toHaveValue(MOCK_ENDPOINT);
  });
});

test.describe('Content script in-page UI', () => {
  test('opens the quick actions menu and translates inside a closed shadow root', async ({
    context,
  }) => {
    await useMockBackend(context);
    const page = await context.newPage();
    const errors: string[] = [];
    const failedRequests: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(String(error));
    });
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('requestfailed', (request) => {
      failedRequests.push(request.url());
    });

    await page.goto('http://127.0.0.1:8891/fields.html');
    await openQuickActionsMenu(page, '#message');

    const menuText = await shadowText(page);
    expect(menuText).toContain('Summarize');
    expect(menuText).toContain('Custom prompt');

    expect(await clickPanelSelector(page, '[data-action="translate"]')).toBe(true);
    const text = await waitForShadowText(page, 'Thanks for the quick turnaround');
    expect(text).toContain('Translation');
    expect(text).toContain('Copy');

    const isolation = await page.evaluate(() => {
      const host = document.querySelector('.local-writing-assistant-host');
      return {
        closed: host?.shadowRoot === null,
        hosts: document.querySelectorAll('[data-local-writer]').length,
      };
    });
    expect(isolation.closed).toBe(true);
    expect(isolation.hosts).toBeGreaterThan(0);

    expect(errors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test('hostile host-page CSS cannot restyle the panel', async ({ context }) => {
    await useMockBackend(context);
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:8891/fields.html?hostile=1');
    await openQuickActionsMenu(page, '#message');

    expect(await clickPanelSelector(page, '[data-action="summarize"]')).toBe(true);
    await waitForShadowText(page, 'Copy');

    const panel = await findPanel(page);
    expect(panel).not.toBeNull();
    if (!panel) {
      return;
    }
    const button = await panelComputedStyles(panel, 'button.bg-primary');
    const popover = await panelComputedStyles(panel, '[data-slot="result-popover"]');
    await panel.session.detach();

    const styles =
      button && popover
        ? {
            fontSize: button['font-size'],
            fontFamily: popover['font-family'],
            background: popover['background-color'],
            borderStyle: popover['border-style'],
          }
        : null;

    expect(styles).not.toBeNull();
    // Hostile page sets buttons to 30px Comic Sans on a yellow background and
    // dashed magenta divs; none of that reaches the shadow tree.
    expect(styles?.fontSize).toBe('12px');
    expect(button?.['background-color']).toBe('rgb(11, 110, 91)');
    expect(styles?.fontFamily).toContain('Inter');
    expect(styles?.background).toBe('rgb(255, 255, 255)');
    expect(styles?.borderStyle).not.toBe('dashed');
  });

  test('password fields never receive the assistant icon', async ({ context }) => {
    await useMockBackend(context);
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:8891/fields.html');
    await page.locator('#password').focus();
    await page.waitForTimeout(600);
    await expect(page.locator('[data-lwa-icon="visible"]')).toHaveCount(0);
  });

  test('excluded domains disable the assistant', async ({ context }) => {
    await patchStoredSettings(context, {}, { excludedDomains: ['localhost'] });

    const page = await context.newPage();
    await page.goto('http://localhost:8892/fields.html');
    await page.locator('#message').focus();
    await page.waitForTimeout(600);
    await expect(page.locator('[data-lwa-icon="visible"]')).toHaveCount(0);
  });

  test('panel stays inside a 320px viewport with long text', async ({ context }) => {
    await useMockBackend(context);
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('http://127.0.0.1:8891/fields.html');
    await openQuickActionsMenu(page, '#long');

    const panel = await findPanel(page);
    expect(panel).not.toBeNull();
    if (!panel) {
      return;
    }
    const bounds = await panelNodeBounds(panel);
    await panel.session.detach();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    expect(bounds).not.toBeNull();
    expect(bounds?.left).toBeGreaterThanOrEqual(0);
    expect(bounds?.right).toBeLessThanOrEqual(320);
    expect(scrollWidth).toBeLessThanOrEqual(320);
  });
});
