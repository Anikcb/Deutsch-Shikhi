import { expect, test } from '@playwright/test';

const resultCount = (page: import('@playwright/test').Page) =>
  page.locator('.result-bar strong');

test.describe('Vocabulary', () => {
  test('lists A1 words grouped by topic @mobile', async ({ page }) => {
    await page.goto('/levels/A1/vocabulary');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'A1 Vocabulary',
    );
    await expect(
      page.getByRole('complementary', { name: 'Topics' }),
    ).toBeVisible();
    await expect(page.locator('article.word').first()).toBeVisible();
    expect(Number(await resultCount(page).textContent())).toBeGreaterThan(100);
  });

  test('search narrows the list and "Clear filters" brings it back', async ({
    page,
  }) => {
    await page.goto('/levels/A1/vocabulary');
    const total = Number(await resultCount(page).textContent());
    // The app shell has its own search box too; this is the word list's.
    const search = page.getByPlaceholder('Search in German, বাংলা or English');

    await search.fill('Bahnhof');
    await expect(
      page.locator('article.word h3', { hasText: /^\s*der\s+Bahnhof\s*$/ }),
    ).toBeVisible();
    expect(Number(await resultCount(page).textContent())).toBeLessThan(total);

    await search.fill('qqqxyz');
    await expect(
      page.getByRole('heading', { name: 'No words match' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(resultCount(page)).toHaveText(String(total));
  });

  test('the word-type filter shows only verbs', async ({ page }) => {
    await page.goto('/levels/A1/vocabulary');
    await page
      .getByRole('group', { name: 'Word type' })
      .getByRole('button', { name: /^Verbs?$/ })
      .click();

    const badges = page.locator('article.word footer .badge');
    await expect(badges.first()).toBeVisible();
    const kinds = new Set(await badges.allTextContents());
    expect([...kinds].map((k) => k.trim())).toEqual(['Verb']);
  });

  test('a level without words says it is being prepared', async ({ page }) => {
    await page.goto('/levels/C2/vocabulary');
    await expect(
      page.getByRole('heading', { name: 'C2 vocabulary is being prepared' }),
    ).toBeVisible();
  });
});
