import { Locator, expect } from '@playwright/test';

/** Reads N from a counter such as "Card 1 of 10" or "Question 2 of 5". */
export async function totalOf(counter: Locator): Promise<number> {
  const match = /of (\d+)/.exec((await counter.textContent()) ?? '');
  expect(match, 'counter shows "… of N"').not.toBeNull();
  return Number(match?.[1]);
}
