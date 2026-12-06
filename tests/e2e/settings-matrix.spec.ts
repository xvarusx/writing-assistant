import { expect, test } from './fixtures.ts';
import {
  getServiceWorker,
  openOptions,
  readStoredSettings,
  saveOptions,
} from './settings-helpers.ts';

test.describe('Settings persistence matrix (US2)', () => {
  test('every kind of control persists through save and reload', async ({
    context,
    extensionId,
  }) => {
    const page = await openOptions(context, extensionId);

    // General: switch + toggle group (sync area).
    const liveSpelling = page.getByRole('switch', { name: 'Live spelling underline' });
    await expect(liveSpelling).toHaveAttribute('aria-checked', 'true');
    await liveSpelling.click();
    await expect(liveSpelling).toHaveAttribute('aria-checked', 'false');
    await page.getByText('Automatic', { exact: true }).click();
    await saveOptions(page);

    let stored = await readStoredSettings(context);
    expect(stored.sync?.['liveSpellingEnabled']).toBe(false);
    expect(stored.sync?.['correctionMode']).toBe('automatic');

    await page.reload();
    await expect(page.getByRole('switch', { name: 'Live spelling underline' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await expect(page.getByText('Automatic', { exact: true })).toBeVisible();

    // Model: text input + slider (sync area).
    await page.getByRole('tab', { name: 'Model' }).click();
    await page.locator('#endpoint').fill('http://127.0.0.1:11435');
    const debounce = page.locator('[role="slider"]').first();
    await debounce.focus();
    await debounce.press('ArrowRight');
    await expect(debounce).toHaveAttribute('aria-valuenow', '1600');
    await saveOptions(page);

    stored = await readStoredSettings(context);
    expect(stored.sync?.['ollamaEndpoint']).toBe('http://127.0.0.1:11435');
    expect(stored.sync?.['debounceMs']).toBe(1600);

    await page.reload();
    await page.getByRole('tab', { name: 'Model' }).click();
    await expect(page.locator('#endpoint')).toHaveValue('http://127.0.0.1:11435');
    await expect(page.getByRole('slider').first()).toHaveAttribute('aria-valuenow', '1600');

    // Sites: list add/remove + textarea (local area).
    await page.getByRole('tab', { name: 'Sites' }).click();
    await page.getByLabel('Add an excluded domain').fill('blocked.example');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByLabel('Excluded CSS selectors').fill('.private-field');
    await saveOptions(page);

    stored = await readStoredSettings(context);
    expect(stored.local?.['excludedDomains']).toEqual(['blocked.example']);
    expect(stored.local?.['excludedSelectors']).toEqual(['.private-field']);

    await page.reload();
    await page.getByRole('tab', { name: 'Sites' }).click();
    await expect(page.getByText('blocked.example')).toBeVisible();
    await expect(page.getByLabel('Excluded CSS selectors')).toHaveValue('.private-field');
    await page.getByRole('button', { name: 'Remove blocked.example' }).click();
    await saveOptions(page);

    stored = await readStoredSettings(context);
    expect(stored.local?.['excludedDomains']).toEqual([]);

    // Dictionary: add/remove through the dictionary messages, not settings.
    await page.getByRole('tab', { name: 'Dictionary' }).click();
    await page.getByLabel('Add a word').fill('ollama');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('ollama')).toBeVisible();

    const worker = await getServiceWorker(context);
    const dictionary = await worker.evaluate(async () => {
      const storedLocal = await chrome.storage.local.get('personalDictionary');
      return storedLocal['personalDictionary'];
    });
    expect(dictionary).toEqual(['ollama']);

    await page.reload();
    await page.getByRole('tab', { name: 'Dictionary' }).click();
    await expect(page.getByText('ollama')).toBeVisible();
    await page.getByRole('button', { name: 'Remove ollama' }).click();
    await expect(page.getByText('No custom words yet.')).toBeVisible();

    // Translation: select (local area).
    await page.getByRole('tab', { name: 'Translation' }).click();
    await page.getByRole('combobox', { name: 'Translate to' }).click();
    await page.getByRole('option', { name: /German/ }).click();
    await saveOptions(page);

    stored = await readStoredSettings(context);
    const translationSettings = stored.local?.['translationSettings'] as
      { targetLanguage?: string } | undefined;
    expect(translationSettings?.targetLanguage).toBe('de');

    await page.reload();
    await page.getByRole('tab', { name: 'Translation' }).click();
    await expect(page.getByRole('combobox', { name: 'Translate to' })).toHaveText(/German/);
  });
});
