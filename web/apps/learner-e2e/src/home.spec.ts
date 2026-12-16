import { expect, test } from '@playwright/test';

test.describe('Home page', () => {
  test('shows the first scene and the six levels @mobile', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/Deutsch-Shikhi/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'wann fährt der nächste Zug',
    );
    await expect(
      page.getByRole('heading', { name: /Six chapters/ }),
    ).toBeVisible();
    // Without the backend the live word count is left out rather than guessed.
    await expect(
      page.getByRole('link', { name: 'Browse the words →' }),
    ).toBeVisible();
  });

  test('"Begin with scene one" opens the first A1 listening scene', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Begin with scene one' }).click();

    await expect(page).toHaveURL(/\/levels\/A1\/listening\/am-bahnhof$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('"Start free" opens the sign-up page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Start free' }).click();

    await expect(page).toHaveURL(/\/join$/);
  });
});
