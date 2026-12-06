import { expect, test } from './fixtures.ts';
import { getServiceWorker, openOptions, readStoredSettings } from './settings-helpers.ts';

test.describe('Settings write failures (US2)', () => {
  test('a rejected sync write shows the real error, keeps the edit, and never reports success', async ({
    context,
    extensionId,
  }) => {
    const page = await openOptions(context, extensionId);
    const worker = await getServiceWorker(context);
    await worker.evaluate(() => {
      chrome.storage.sync.set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
    });

    const liveSpelling = page.getByRole('switch', { name: 'Live spelling underline' });
    await liveSpelling.click();
    await expect(liveSpelling).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('button', { name: 'Save changes' }).click();

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('QUOTA_BYTES quota exceeded', { timeout: 10_000 });
    await expect(page.getByText('Settings saved.')).toHaveCount(0);
    await expect(liveSpelling).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled();

    // The failed sync write must not be reported as persisted.
    const stored = await readStoredSettings(context);
    expect(stored.sync?.['liveSpellingEnabled']).toBe(true);
  });
});
