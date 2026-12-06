import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  return errors;
}

function assertNoRemoteOrMissingAssets(page: Page): string[] {
  const failures: string[] = [];
  page.on('requestfailed', (request) => {
    failures.push(`failed: ${request.url()}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      failures.push(`${String(response.status())}: ${response.url()}`);
    }
  });
  return failures;
}

test.describe('Toolbar popup (Issue 1)', () => {
  test('manifest entry resolves to popup.html with no competing onClicked listener', async ({
    context,
  }) => {
    const [worker] = context.serviceWorkers();
    if (!worker) {
      throw new Error('No service worker');
    }
    await worker.evaluate(() => {
      const manifest = chrome.runtime.getManifest() as {
        action?: { default_popup?: string };
      };
      if (manifest.action?.default_popup !== 'popup.html') {
        throw new Error('default_popup is not popup.html');
      }
      if (chrome.action.onClicked.hasListeners()) {
        throw new Error('competing action.onClicked listener registered');
      }
    });
  });

  test('renders at a stable 340px width with zero console errors', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    const errors = collectConsoleErrors(page);
    const assetFailures = assertNoRemoteOrMissingAssets(page);

    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    // No inline script: the only script tag must be an external module.
    const inlineScripts = await page.locator('script:not([src])').count();
    expect(inlineScripts).toBe(0);

    // Popup shell is 340px wide and does not resize after settings resolve.
    const popup = page.locator('#app > div').first();
    await expect(popup).toBeVisible();
    const before = await popup.evaluate((el) => el.getBoundingClientRect().width);
    expect(before).toBe(340);

    await page.waitForTimeout(500); // let settings resolve
    const after = await popup.evaluate((el) => el.getBoundingClientRect().width);
    expect(after).toBe(340);

    // All quick actions and both buttons visible.
    await expect(page.getByRole('tab', { name: 'Status' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Write Email' })).toBeVisible();

    expect(errors).toEqual([]);
    expect(assetFailures).toEqual([]);
    await page.close();
  });
});
