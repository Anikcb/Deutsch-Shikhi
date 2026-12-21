import { expect, test } from '@playwright/test';

test.describe('Dictation', () => {
  test('a round can be started from Listening, answered and finished @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/listening');
    await page.getByRole('main').getByRole('link', { name: /Dictation/ }).click();
    await expect(page).toHaveURL(/\/levels\/A1\/dictation$/);
    await expect(page.getByRole('button', { name: /^Play/ })).toBeVisible();

    // Give up on the first sentence, then type nonsense for the others.
    await page.getByRole('button', { name: /Show answer/ }).click();
    await expect(page.locator('.correct')).not.toBeEmpty();

    for (let i = 2; i <= 5; i++) {
      await page.getByRole('button', { name: 'Next sentence' }).click();
      await expect(page.getByText(`Sentence ${i} of 5`)).toBeVisible();
      const answer = page.getByLabel(/Write what you hear/);
      await expect(answer).toBeFocused();
      await answer.fill('qqq');
      await answer.press('Enter');
      await expect(page.locator('.verdict')).toContainText('Not quite');
    }

    await page.getByRole('button', { name: 'See result' }).click();
    await expect(page.locator('.score')).toHaveText('0 / 5');
    await page.getByRole('button', { name: 'Another round' }).click();
    await expect(page.getByText('Sentence 1 of 5')).toBeVisible();
  });

  test('a level without words has no dictation yet', async ({ page }) => {
    await page.goto('/levels/C1/dictation');
    await expect(
      page.getByRole('heading', { name: 'C1 dictation is being prepared' }),
    ).toBeVisible();
  });
});
