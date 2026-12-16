import { expect, test } from '@playwright/test';
import { totalOf } from './support';

test.describe('Flashcards', () => {
  test('flip a card, rate it, and move to the next one @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/flashcards');

    await expect(page.getByText(/^Card 1 of \d+$/)).toBeVisible();
    await page.getByRole('button', { name: 'Show answer' }).click();

    const rating = page.getByRole('group', {
      name: 'How well did you know it?',
    });
    await expect(rating).toBeVisible();
    await rating.getByRole('button', { name: /^Good/ }).click();

    await expect(page.getByText(/^Card 2 of \d+$/)).toBeVisible();
  });

  test('a whole session ends with the tally, and progress survives a reload', async ({
    page,
  }) => {
    await page.goto('/levels/A1/flashcards');
    const counter = page.getByText(/^Card \d+ of \d+$/);
    await expect(counter).toBeVisible();
    const total = await totalOf(counter);

    // Keyboard path: Space flips, 3 = Good.
    for (let i = 0; i < total; i++) {
      await expect(page.getByText(`Card ${i + 1} of ${total}`)).toBeVisible();
      await page.keyboard.press('Space');
      await page.keyboard.press('3');
    }

    await expect(
      page.getByText(`Session complete · ${total} cards`),
    ).toBeVisible();
    await expect(
      page.getByText('Progress is saved on this device.'),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByText(new RegExp(`${total} learned`))).toBeVisible();
  });

  test('a level without words has no cards yet', async ({ page }) => {
    await page.goto('/levels/C1/flashcards');
    await expect(
      page.getByRole('heading', { name: 'C1 flashcards are being prepared' }),
    ).toBeVisible();
  });
});
