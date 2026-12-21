import { expect, test } from '@playwright/test';

test.describe("Today's plan", () => {
  test('a plan is made, ticks itself off and stays after a reload @mobile', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page.locator('[name=level]').selectOption('A1');
    await page.getByLabel('Time a day').selectOption('20');
    const exam = new Date(Date.now() + 60 * 86_400_000);
    await page
      .getByLabel('Exam date (optional)')
      .fill(exam.toISOString().slice(0, 10));
    await page.getByRole('button', { name: 'Make my plan' }).click();
    await expect(page.getByText('days until your exam')).toBeVisible();
    await expect(page.locator('.step')).toHaveCount(3);
    await expect(page.getByText('0 of 3 done')).toBeVisible();
    const wider = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(wider).toBeLessThanOrEqual(0);

    await page.getByRole('link', { name: /Review 10 words/ }).click();
    for (let i = 0; i < 10; i++) {
      await page.locator('.fc').click();
      await page.locator('.rate').getByRole('button', { name: /Good/ }).click();
    }

    await page.goto('/dashboard');
    await expect(page.getByText('1 of 3 done')).toBeVisible();
    await expect(page.locator('.step.done')).toContainText('Review 10 words');
  });
});
