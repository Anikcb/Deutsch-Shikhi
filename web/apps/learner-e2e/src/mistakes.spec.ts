import { expect, test } from '@playwright/test';

test.describe('Mistake notebook', () => {
  test('a wrong answer is collected, practised and kept for another day @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/mistakes');
    await expect(page.getByText('No mistakes yet')).toBeVisible();

    // The first option is right in the first exercise of this lesson.
    await page.goto('/levels/A1/grammar/personal-pronouns-and-sein');
    await page.locator('.option').last().click();
    await expect(page.locator('.option.wrong')).toBeVisible();

    await page.goto('/dashboard');
    await expect(page.getByText('1 A1 mistake to practise')).toBeVisible();
    await page.getByRole('link', { name: 'Open the notebook' }).click();
    await expect(page.locator('.mistake')).toHaveCount(1);

    await page.getByRole('button', { name: /^Practise 1 now/ }).click();
    await page.locator('.option').first().click();
    const wider = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(wider).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.score')).toHaveText('1 / 1');

    await page.getByRole('button', { name: 'Back to the notebook' }).click();
    await page.reload();
    await expect(page.locator('.mistake')).toContainText('1 of 3 right');
    await expect(page.getByText('come back tomorrow')).toBeVisible();
  });
});
