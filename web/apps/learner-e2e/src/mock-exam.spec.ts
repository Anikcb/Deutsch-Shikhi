import { Page, expect, test } from '@playwright/test';

const widerThanScreen = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );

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

  test('Schreiben marks the form and compares the message with a model @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/tests/modelltest-1');
    await page.getByRole('button', { name: 'Only Schreiben' }).click();
    await page.getByLabel(/Vorname/).fill('Tanvir');
    await page.getByLabel(/Straße/).fill('gartenstr. 8');
    await page.getByLabel(/Beruf/).fill('Koch');
    await page.getByLabel(/Kurstag/).fill('Mittwoch');
    await page.getByLabel(/Zahlung/).fill('bar');
    const message = 'Guten Tag, meine Jacke ist bei Ihnen. Sie ist blau.';
    await page.getByLabel(/Your message/).fill(message);
    await expect(page.getByText('6 of 6 answered')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(/Your message/)).toHaveValue(message);
    await expect(page.locator('.clock')).toHaveText(/(20:00|19:\d\d)/);
    expect(await widerThanScreen(page)).toBe(false);
    await page.getByRole('button', { name: 'Finish Schreiben' }).click();

    await expect(
      page.getByRole('heading', { name: 'Compare your answers' }),
    ).toBeFocused();
    await page.getByRole('checkbox', { name: /why I am writing/ }).check();
    await page.getByRole('checkbox', { name: /described the jacket/ }).check();
    expect(await widerThanScreen(page)).toBe(false);
    await page.getByRole('button', { name: /See my result/ }).click();

    // Four of five gaps, and two checks of two points each.
    await expect(page.locator('.score')).toHaveText('8 / 15');
    await expect(page.getByText('Right answer: Samstag')).toBeVisible();
  });

  test('Sprechen keeps the recordings to compare them with the models @mobile', async ({
    page,
  }) => {
    await page.goto('/levels/A1/tests/modelltest-1');
    await page.getByRole('button', { name: 'Only Sprechen' }).click();
    const cards = page.locator('ds-own-task');
    await expect(cards).toHaveCount(11);
    await cards
      .first()
      .getByRole('button', { name: /Record/ })
      .click();
    await expect(page.locator('.timer')).toContainText('0:01', {
      timeout: 20_000,
    });
    await page.getByRole('button', { name: /Stop/ }).click();
    await expect(page.getByText('1 of 11 answered')).toBeVisible();
    expect(await widerThanScreen(page)).toBe(false);
    await page.getByRole('button', { name: 'Finish Sprechen' }).click();
    await page.getByRole('button', { name: 'Finish anyway' }).click();

    const checks = page.getByRole('checkbox');
    await expect(checks).toHaveCount(15);
    await expect(page.locator('audio')).toHaveCount(1);
    await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
    for (const check of await checks.all()) await check.check();
    await page.getByRole('button', { name: /See my result/ }).click();
    await expect(page.locator('.score')).toHaveText('15 / 15');
  });

  test('a level without mock exams says so', async ({ page }) => {
    await page.goto('/levels/B1/tests');
    await expect(
      page.getByRole('heading', { name: 'B1 Mock exams are being prepared' }),
    ).toBeVisible();
  });
});
