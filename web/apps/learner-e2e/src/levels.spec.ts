import { expect, test } from '@playwright/test';

test.describe('Levels', () => {
  test('A1 lists its sections and links to vocabulary @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('A1');
    for (const section of ['Vocabulary', 'Grammar', 'Reading', 'Listening']) {
      await expect(
        page.getByRole('heading', { level: 2, name: section, exact: true }),
      ).toBeVisible();
    }

    await page.getByRole('link', { name: 'A1 vocabulary' }).click();
    await expect(page).toHaveURL(/\/levels\/A1\/vocabulary$/);
  });

  test('the pager moves from A1 to A2', async ({ page }) => {
    await page.goto('/levels/A1');
    await page.getByRole('link', { name: /^A2 .*→$/ }).click();

    await expect(page).toHaveURL(/\/levels\/A2$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('A2');
  });

  test('an unknown level says so', async ({ page }) => {
    await page.goto('/levels/Z9');

    await expect(
      page.getByRole('heading', { name: 'Level not found' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'See all levels' }),
    ).toBeVisible();
  });

  test('old links open the section in the last level visited', async ({
    page,
  }) => {
    await page.goto('/levels/A2');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('A2');

    await page.goto('/review');
    await expect(page).toHaveURL(/\/levels\/A2\/flashcards$/);
  });

  test('an unknown address goes back home', async ({ page }) => {
    await page.goto('/does-not-exist');
    await expect(page).toHaveURL(/\/$/);
  });
});
