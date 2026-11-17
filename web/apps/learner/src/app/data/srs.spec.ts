import { DAY, MINUTE, buildSession, nextLabel, schedule } from './srs';

const NOW = 1_800_000_000_000;

describe('schedule', () => {
  it('brings a forgotten card back within a minute', () => {
    expect(schedule(undefined, 'again', NOW)).toEqual({
      due: NOW + MINUTE,
      interval: 0,
      reps: 1,
    });
  });

  it('grows the interval for good and easy answers', () => {
    const first = schedule(undefined, 'good', NOW);
    expect(first.interval).toBe(1);
    expect(schedule(first, 'good', NOW).interval).toBe(3);
    expect(schedule(undefined, 'easy', NOW).due).toBe(NOW + 4 * DAY);
  });

  it('resets the interval after a lapse', () => {
    expect(
      schedule({ due: NOW, interval: 10, reps: 5 }, 'again', NOW).interval,
    ).toBe(0);
  });
});

describe('nextLabel', () => {
  it('describes when the card returns', () => {
    expect(nextLabel(undefined, 'again', NOW)).toBe('< 1 min');
    expect(nextLabel(undefined, 'hard', NOW)).toBe('10 min');
    expect(nextLabel(undefined, 'good', NOW)).toBe('1 day');
    expect(nextLabel(undefined, 'easy', NOW)).toBe('4 days');
  });
});

describe('buildSession', () => {
  it('puts due cards first, then new cards, and skips cards scheduled later', () => {
    const items = ['a', 'b', 'c', 'd'];
    const states = {
      a: { due: NOW + DAY, interval: 1, reps: 1 },
      b: { due: NOW - 10, interval: 1, reps: 1 },
      c: { due: NOW - 100, interval: 1, reps: 1 },
    };

    expect(buildSession(items, (i) => i, states, NOW)).toEqual(['c', 'b', 'd']);
  });
});
