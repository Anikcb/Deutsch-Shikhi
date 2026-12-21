import { expect, test } from '@playwright/test';

test.describe('Mock exam', () => {
  test('Lesen can be taken, survives a reload and is graded @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/tests');
    await page.getByRole('link', { name: /A1 mock exam 1/ }).click();
    await page.getByRole('button', { name: /Only Lesen/ }).click();
    await expect(page.locator('.clock')).toHaveText(/2[45]:\d\d/);

    const questions = page.locator('fieldset');
    await expect(questions).toHaveCount(15);
    await questions.first().getByText('Richtig').click();
    await page.reload();
    await expect(questions.first().getByRole('radio').first()).toBeChecked();

    for (let i = 1; i < 15; i++)
      await questions.nth(i).getByRole('radio').first().check();
    await expect(page.getByText('15 of 15 answered')).toBeVisible();
    await page.getByRole('button', { name: 'Finish Lesen' }).click();

    // The first option is right in 8 of the 15 Lesen questions.
    await expect(page.locator('.score')).toHaveText('8 / 15');
    await expect(page.locator('.explain')).toHaveCount(15);
  });

  test('a level without mock exams says so', async ({ page }) => {
    await page.goto('/levels/B1/tests');
    await expect(
      page.getByRole('heading', { name: 'B1 Mock exams are being prepared' }),
    ).toBeVisible();
  });
});
