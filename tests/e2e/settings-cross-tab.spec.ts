import { expect, test } from './fixtures.ts';
import { openOptions, saveOptions } from './settings-helpers.ts';

test.describe('Settings cross-tab behaviour (US2)', () => {
  test('adopts external changes when clean, keeps unsaved edits, and Discard restores storage', async ({
    context,
    extensionId,
  }) => {
    const pageA = await openOptions(context, extensionId);
    const pageB = await openOptions(context, extensionId);

    const liveSpellingA = pageA.getByRole('switch', { name: 'Live spelling underline' });
    const suggestionsA = pageA.getByRole('switch', {
      name: 'Translation & improvement suggestions',
    });
    const liveSpellingB = pageB.getByRole('switch', { name: 'Live spelling underline' });

    // Clean page adopts the change made in the other tab.
    await liveSpellingB.click();
    await expect(liveSpellingB).toHaveAttribute('aria-checked', 'false');
    await saveOptions(pageB);
    await expect(liveSpellingA).toHaveAttribute('aria-checked', 'false', { timeout: 10_000 });

    // Unsaved edits survive an external change, with a non-blocking notice.
    await suggestionsA.click();
    await expect(suggestionsA).toHaveAttribute('aria-checked', 'false');
    await liveSpellingB.click();
    await expect(liveSpellingB).toHaveAttribute('aria-checked', 'true');
    await saveOptions(pageB);

    await expect(pageA.getByText('Stored settings changed in another tab.')).toBeVisible({
      timeout: 10_000,
    });
    await expect(suggestionsA).toHaveAttribute('aria-checked', 'false');
    await expect(liveSpellingA).toHaveAttribute('aria-checked', 'false');

    // Discard drops the local edit and adopts the newest stored snapshot.
    await pageA.getByRole('button', { name: 'Discard' }).click();
    await expect(suggestionsA).toHaveAttribute('aria-checked', 'true');
    await expect(pageA.getByText('Stored settings changed in another tab.')).toHaveCount(0);
    await expect(pageA.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });
});
