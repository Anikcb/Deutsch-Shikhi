import { expect, test } from '@playwright/test';

test.describe('Theme', () => {
  test('follows a dark device setting until the learner picks one', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(
      page.getByRole('button', { name: 'Switch to light mode' }),
    ).toBeVisible();
  });

  test('follows a light device setting until the learner picks one', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(
      page.getByRole('button', { name: 'Switch to dark mode' }),
    ).toBeVisible();
  });

  test('the toggle switches the theme and remembers the choice @mobile', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const html = page.locator('html');

    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');

    // The saved choice wins over the device setting after a reload.
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(
      page.getByRole('button', { name: 'Switch to dark mode' }),
    ).toBeVisible();
  });
});
