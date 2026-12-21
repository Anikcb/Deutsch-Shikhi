import { expect, test } from '@playwright/test';
import { totalOf } from './support';

test.describe('Reading', () => {
  test('the A1 list opens the first text @mobile', async ({ page }) => {
    await page.goto('/levels/A1/reading');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'A1 Reading',
    );
    await page.getByRole('link', { name: /An email from Rafi/ }).click();

    await expect(page).toHaveURL(/\/levels\/A1\/reading\/eine-email-von-rafi$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'An email from Rafi' }),
    ).toBeVisible();
  });

  test('tapping a word shows its meaning, and the translation toggles', async ({
    page,
  }) => {
    await page.goto('/levels/A1/reading/eine-email-von-rafi');

    const firstWord = page.locator('article.text button.w').first();
    await firstWord.click();
    const card = page.locator('.word-card');
    await expect(card.locator('.headword')).toBeVisible();
    await expect(card.locator('.meaning-bn')).not.toBeEmpty();

    const toggle = page.getByRole('button', { name: /Show translation/ });
    await toggle.click();
    await expect(
      page.getByRole('button', { name: /Hide translation/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('article.text p.en').first()).toBeVisible();
  });

  test('a word saved from a text comes first in the flashcards @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/reading/eine-email-von-rafi');
    await page
      .locator('article.text button.w')
      .filter({ hasText: /^Informatiker$/ })
      .click();
    const card = page.locator('.word-card');
    await card.getByRole('button', { name: /Add to flashcards/ }).click();

    const link = card.getByRole('link', { name: /In your [AB]\d flashcards/ });
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/flashcards$/);
    await expect(page.locator('.front .word')).toContainText('Informatiker');
  });

  test('answering every question records the best score on the list', async ({
    page,
  }) => {
    await page.goto('/levels/A1/reading/eine-email-von-rafi');
    const questions = page.locator('ds-exercise-set');
    const counter = questions.getByText(/Question \d+ of \d+/);
    await expect(counter).toBeVisible();
    const total = await totalOf(counter);

    for (let i = 0; i < total; i++) {
      await questions
        .getByRole('group', { name: 'Answers' })
        .getByRole('button')
        .first()
        .click();
      await expect(questions.getByRole('status')).toBeVisible();
      await questions
        .getByRole('button', { name: i + 1 === total ? 'See result' : 'Next' })
        .click();
    }

    await expect(questions.locator('.score')).toHaveText(
      new RegExp(`/ ${total}`),
    );
    await expect(
      page.getByText(new RegExp(`Best \\d+/${total}`)),
    ).toBeVisible();

    await page.goto('/levels/A1/reading');
    await expect(page.getByText(/1 of \d+ done/)).toBeVisible();
  });

  test('an unknown text says so', async ({ page }) => {
    await page.goto('/levels/A1/reading/no-such-text');
    await expect(
      page.getByRole('heading', { name: 'Text not found' }),
    ).toBeVisible();
  });
});
