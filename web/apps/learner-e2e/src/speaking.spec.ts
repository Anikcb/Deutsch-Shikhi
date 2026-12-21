import { expect, test } from '@playwright/test';

// Chromium's test microphone beeps, so a real recording can be made without a person.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

test.describe('Speaking practice', () => {
  test('an answer can be recorded, compared and checked @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/speaking');
    await page.getByRole('link', { name: /Introduce yourself/ }).click();
    await page.getByRole('button', { name: /Start/ }).click();
    await expect(page.getByText('Wohnort')).toBeVisible();

    await page.getByRole('button', { name: /Record/ }).click();
    // The first start of the browser's audio takes a few seconds on a busy machine.
    await expect(page.locator('.timer')).toContainText('0:01', {
      timeout: 20_000,
    });
    await page.getByRole('button', { name: /Stop/ }).click();
    await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);

    for (let card = 1; card <= 4; card++) {
      await expect(page.getByText(`Card ${card} of 4`)).toBeVisible();
      await page.getByRole('button', { name: /Show a model answer/ }).click();
      await page.locator('.checks input').first().check();
      await page
        .getByRole('button', { name: card < 4 ? /Next card/ : /Finish/ })
        .click();
    }

    await expect(page.locator('.score')).toHaveText('4 / 11');
    await page.getByRole('link', { name: /All A1 speaking tasks/ }).click();
    await expect(page.getByText('1 of 6 done')).toBeVisible();
  });
});
