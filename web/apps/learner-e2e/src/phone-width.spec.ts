import { expect, test } from '@playwright/test';

/** Pages whose content could be wider than a phone: tables, long German words, rows of buttons. */
const PAGES = [
  ['/levels/A1/grammar/personal-pronouns-and-sein', '.option'],
  ['/levels/A2/grammar/two-way-prepositions', '.option'],
  ['/levels/A1/reading', 'a.lesson'],
  ['/levels/A1/listening/im-cafe', '.option'],
  ['/levels/A1/articles', '.art-btn'],
  ['/levels/A1/dictation', 'input.answer'],
  ['/levels/A1/mistakes', 'h1'],
] as const;

for (const [path, ready] of PAGES) {
  test(`${path} fits the screen @mobile`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    const { content, screen } = await page.evaluate(() => ({
      content: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth,
    }));
    expect(content).toBeLessThanOrEqual(screen);
  });
}
