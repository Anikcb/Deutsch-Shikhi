import { expect, test } from '@playwright/test';

test.describe('Grammar', () => {
  test('the A1 list opens a lesson with exercises', async ({ page }) => {
    await page.goto('/levels/A1/grammar');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'A1 Grammar',
    );
    const lessons = page.locator('ol.lessons a.lesson');
    await expect(lessons).toHaveCount(10);

    await lessons.first().click();
    await expect(page).toHaveURL(/\/levels\/A1\/grammar\/[a-z-]+$/);
    await expect(page.locator('ds-exercise-set')).toBeVisible();
  });
});
