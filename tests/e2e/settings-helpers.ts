import { expect, type BrowserContext, type Page } from '@playwright/test';

/** Wake (or wait for) the MV3 service worker that owns the settings store. */
export async function getServiceWorker(context: BrowserContext) {
  const [existing] = context.serviceWorkers();
  if (existing) {
    return existing;
  }
  return context.waitForEvent('serviceworker');
}

export interface StoredAreas {
  sync: Record<string, unknown> | undefined;
  local: Record<string, unknown> | undefined;
}

/** Read the two persisted settings areas from the extension's own worker. */
export async function readStoredSettings(context: BrowserContext): Promise<StoredAreas> {
  const worker = await getServiceWorker(context);
  return worker.evaluate(async () => {
    const sync = await chrome.storage.sync.get('settings.sync');
    const local = await chrome.storage.local.get('settings.local');
    return {
      sync: sync['settings.sync'] as Record<string, unknown> | undefined,
      local: local['settings.local'] as Record<string, unknown> | undefined,
    };
  });
}

/** Open the options page and wait until the persisted draft has been adopted. */
export async function openOptions(context: BrowserContext, extensionId: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(page.getByRole('tab', { name: 'General' })).toBeVisible();
  // The load effect replaces the defaults with the worker snapshot.
  await page.waitForTimeout(300);
  return page;
}

export async function saveOptions(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Settings saved.').first()).toBeVisible({ timeout: 10_000 });
}
