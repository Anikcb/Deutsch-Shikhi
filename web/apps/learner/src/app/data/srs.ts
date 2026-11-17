/**
 * A small spaced-repetition scheduler used until the Learning service (FSRS) exists.
 * Pure functions, so they are easy to test and to replace later.
 */
export type Grade = 'again' | 'hard' | 'good' | 'easy';

export interface CardState {
  /** When the card is next due (ms since epoch). */
  due: number;
  /** Current interval in days; 0 while the card is still being learned. */
  interval: number;
  reps: number;
}

export const MINUTE = 60_000;
export const DAY = 86_400_000;

export function schedule(
  prev: CardState | undefined,
  grade: Grade,
  now: number,
): CardState {
  const last = prev?.interval ?? 0;
  const reps = (prev?.reps ?? 0) + 1;
  switch (grade) {
    case 'again':
      return { due: now + MINUTE, interval: 0, reps };
    case 'hard':
      return last === 0
        ? { due: now + 10 * MINUTE, interval: 0, reps }
        : {
            due: now + Math.max(1, Math.round(last * 1.2)) * DAY,
            interval: Math.max(1, Math.round(last * 1.2)),
            reps,
          };
    case 'good': {
      const interval = last === 0 ? 1 : Math.round(last * 2.5);
      return { due: now + interval * DAY, interval, reps };
    }
    case 'easy': {
      const interval = last === 0 ? 4 : Math.round(last * 3.5);
      return { due: now + interval * DAY, interval, reps };
    }
  }
}

/** Human label for when a card would come back, shown on the grade buttons. */
export function nextLabel(
  prev: CardState | undefined,
  grade: Grade,
  now: number,
): string {
  const ms = schedule(prev, grade, now).due - now;
  if (ms < DAY) {
    const minutes = Math.round(ms / MINUTE);
    return minutes <= 1 ? '< 1 min' : `${minutes} min`;
  }
  const days = Math.round(ms / DAY);
  return days === 1 ? '1 day' : `${days} days`;
}

/** Due cards first (oldest first), then new cards in list order, up to `size`. */
export function buildSession<T>(
  items: readonly T[],
  key: (item: T) => string,
  states: Record<string, CardState>,
  now: number,
  size = 10,
): T[] {
  const due = items
    .filter((item) => states[key(item)] && states[key(item)].due <= now)
    .sort((a, b) => states[key(a)].due - states[key(b)].due);
  const fresh = items.filter((item) => !states[key(item)]);
  return [...due, ...fresh].slice(0, size);
}
