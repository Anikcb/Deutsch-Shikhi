import { Page, expect, test } from '@playwright/test';

/**
 * Schreiben with AI feedback. The e2e server has no backend, so the Assessment and Identity calls
 * are answered here; the model's slow reply is imitated by "pending" first and "ready" on the next ask.
 */

const text = (de: string, en: string, bn: string) => ({ de, en, bn });

const TASK = {
  id: 'a1-message-004',
  level: 'A1',
  kind: 'message',
  register: 'informal',
  situation: text(
    'Ihr Bus hat Verspätung. Schreiben Sie Mia eine Nachricht.',
    'Your bus is late. Write Mia a message.',
    'আপনার বাস দেরি করছে। মিয়াকে একটি মেসেজ লিখুন।',
  ),
  points: [
    text('Schreiben Sie, dass Sie später kommen.', 'Say that you will be late.', 'লিখুন যে আপনার আসতে দেরি হবে।'),
    text('Schreiben Sie, wann Sie da sind.', 'Say when you will be there.', 'কখন পৌঁছাবেন, তা লিখুন।'),
  ],
  words: { min: 20, max: 40 },
};

const ANSWER = 'Hallo Mia, mein Bus hat Verspätung. Ich kommen später, um 19:20 Uhr. Bis gleich! Rahim';

const FEEDBACK = {
  version: 1,
  points: ['covered', 'covered'],
  scores: {
    task: { score: 3, reason: { en: 'Both points.', bn: 'দুটি বিষয়ই আছে।' } },
    coherence: { score: 3, reason: { en: 'Clear.', bn: 'পরিষ্কার।' } },
    vocabulary: { score: 2, reason: { en: 'Simple.', bn: 'সহজ।' } },
    accuracy: { score: 2, reason: { en: 'One mistake.', bn: 'একটি ভুল।' } },
  },
  corrections: [
    {
      original: 'Ich kommen',
      corrected: 'Ich komme',
      type: 'verb-form',
      severity: 'error',
      explain: { en: 'With ich, the verb ends in -e: Ich komme.', bn: 'ich-এর সাথে ক্রিয়ার শেষে -e হয়: Ich komme।' },
    },
  ],
  correctedText: ANSWER.replace('Ich kommen', 'Ich komme'),
  praise: { en: 'Good greeting.', bn: 'ভালো সম্ভাষণ।' },
  summary: { en: 'Nearly there.', bn: 'প্রায় হয়ে গেছে।' },
  practice: ['separable-verbs'],
};

async function backend(page: Page, signedIn: boolean) {
  await page.route('**/api/identity/auth/refresh', (route) =>
    signedIn
      ? route.fulfill({
          json: {
            accessToken: 'test-token',
            expiresAt: '2099-01-01T00:00:00Z',
            user: {
              id: 'u1',
              email: 'rahim@example.test',
              displayName: 'Rahim',
              preferredLanguage: 'bn',
              goal: null,
              startLevel: 'A1',
              roles: [],
            },
          },
        })
      : route.fulfill({ status: 401, json: {} }),
  );
  await page.route('**/api/assessment/schreiben/tasks?level=A1', (route) =>
    route.fulfill({ json: [{ ...TASK, pointCount: 2, points: undefined }] }),
  );
  await page.route('**/api/assessment/schreiben/tasks/a1-message-004', (route) => route.fulfill({ json: TASK }));

  let asks = 0;
  const submission = (status: string) => ({
    id: 's1',
    taskId: TASK.id,
    answer: ANSWER,
    status,
    feedback: status === 'ready' ? FEEDBACK : null,
    problems: [],
    createdAt: '2026-12-09T10:00:00Z',
    completedAt: status === 'ready' ? '2026-12-09T10:00:30Z' : null,
  });
  await page.route('**/api/assessment/schreiben/submissions**', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ taskId: TASK.id, answer: ANSWER });
      expect(request.headers()['authorization']).toBe('Bearer test-token');
      return route.fulfill({ status: 202, json: submission('pending') });
    }
    if (request.url().includes('taskId=')) return route.fulfill({ json: [] });
    asks += 1;
    return route.fulfill({ json: submission(asks < 2 ? 'working' : 'ready') });
  });
}

test.describe('Writing', () => {
  test('the A1 list opens a task @mobile', async ({ page }) => {
    await backend(page, false);
    await page.goto('/levels/A1/writing');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('A1 Writing');
    await page.getByRole('link', { name: /Write Mia a message/ }).click();

    await expect(page).toHaveURL(/\/levels\/A1\/writing\/a1-message-004$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TASK.situation.de);
    await expect(page.getByRole('link', { name: 'Log in to get feedback' })).toBeVisible();
  });

  test('a signed-in learner sends a text and reads the AI feedback', async ({ page }) => {
    await backend(page, true);
    await page.goto('/levels/A1/writing/a1-message-004');

    const box = page.getByRole('textbox', { name: 'Your text' });
    await box.fill(ANSWER);
    await expect(page.locator('.count')).toContainText('15 words');
    await page.getByRole('button', { name: 'Check my text' }).click();

    await expect(page.getByRole('status')).toContainText('Checking your text');
    await expect(page.locator('.ai-warning')).toContainText('AI feedback, not a teacher', { timeout: 15_000 });
    await expect(page.locator('.correction')).toContainText('ich-এর সাথে ক্রিয়ার শেষে -e হয়');
    await expect(page.locator('.score').first()).toContainText('3/3');
    await expect(page.getByRole('link', { name: 'Separable verbs' })).toHaveAttribute(
      'href',
      '/levels/A1/grammar/separable-verbs',
    );
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();
  });
});
