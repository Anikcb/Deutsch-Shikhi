import { TestBed } from '@angular/core/testing';
import {
  DailyPlan,
  PlanInput,
  PlanLesson,
  buildPlan,
  daysUntil,
  pace,
} from './daily-plan';
import { LessonProgress, lessonKey } from './lesson-progress';
import { Mistakes } from './mistakes';

const lessons = (
  kind: PlanLesson['kind'],
  total: number,
  done = 0,
): PlanLesson[] =>
  Array.from({ length: total }, (_, i) => ({
    kind,
    slug: `${kind}-${i + 1}`,
    title: { en: `${kind} ${i + 1}`, bn: '…' },
    done: i < done,
  }));

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  level: 'A1',
  minutes: 30,
  day: 1,
  lessons: [...lessons('grammar', 10), ...lessons('reading', 10)],
  mistakes: 0,
  writing: false,
  voice: true,
  ...over,
});
const kinds = (over: Partial<PlanInput>) =>
  buildPlan(input(over)).map((i) => i.kind);
const minutes = (over: Partial<PlanInput>) =>
  buildPlan(input(over)).reduce((sum, i) => sum + i.minutes, 0);

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

describe('buildPlan', () => {
  it('never takes longer than the learner has', () => {
    for (const time of [20, 30, 45, 60])
      for (const mistakes of [0, 3, 40])
        for (const writing of [true, false])
          for (const day of [0, 1, 2]) {
            const total = minutes({ minutes: time, mistakes, writing, day });
            expect(total).toBeLessThanOrEqual(time);
            expect(total).toBeGreaterThanOrEqual(time * 0.75);
          }
  });

  it('starts with cards and mistakes, and always has something new', () => {
    expect(kinds({ minutes: 20, mistakes: 4 })).toEqual([
      'cards',
      'mistakes',
      'grammar',
    ]);
  });

  it('asks for at most ten mistakes, and only for those there are', () => {
    const target = (mistakes: number) =>
      buildPlan(input({ mistakes })).find((i) => i.kind === 'mistakes')?.target;
    expect(target(3)).toBe(3);
    expect(target(40)).toBe(10);
  });

  it('takes the next lesson of the section that is furthest behind', () => {
    const plan = buildPlan(
      input({
        minutes: 20,
        lessons: [
          ...lessons('grammar', 10, 5),
          ...lessons('listening', 5, 1),
          ...lessons('speaking', 6, 6),
        ],
      }),
    );
    expect(plan.find((i) => i.slug)).toMatchObject({
      kind: 'listening',
      slug: 'listening-2',
      key: 'listening:A1:listening-2',
    });
  });

  it('has writing every third day, and every day with 45 minutes or more', () => {
    const days = (time: number) =>
      [0, 1, 2].map((day) =>
        kinds({ minutes: time, writing: true, day }).includes('writing'),
      );
    expect(days(20)).toEqual([true, false, false]);
    expect(days(45)).toEqual([true, true, true]);
  });

  it('fills the time with practice when every lesson is done', () => {
    const plan = buildPlan(input({ lessons: lessons('grammar', 10, 10) }));
    expect(plan.map((i) => i.kind)).toEqual(['cards', 'articles', 'dictation']);
    expect(plan[0].target).toBe(30);
  });

  it('leaves dictation out where the browser has no voice', () => {
    expect(kinds({ minutes: 60, voice: false })).not.toContain('dictation');
  });
});

describe('pace', () => {
  it('says whether the lessons fit in before the exam', () => {
    expect(pace(input({ minutes: 20 }), 30)).toEqual({ left: 20, fits: true });
  });

  it('names the shortest daily time that is enough', () => {
    expect(pace(input({ minutes: 20 }), 10)).toEqual({
      left: 20,
      fits: false,
      enough: 30,
    });
    expect(pace(input({ minutes: 20 }), 2)).toEqual({ left: 20, fits: false });
  });
});

describe('daysUntil', () => {
  it('counts calendar days, whatever the time of day', () => {
    expect(daysUntil('2026-12-22', at(21, 23))).toBe(1);
    expect(daysUntil('2026-12-21', at(21, 1))).toBe(0);
    expect(daysUntil('2026-12-20', at(21))).toBe(-1);
    // Across the change to summer time, when one day has 23 hours.
    expect(daysUntil('2027-04-01', new Date(2027, 2, 27, 12).getTime())).toBe(
      5,
    );
  });
});

describe('DailyPlan', () => {
  const settings = { level: 'A1' as const, minutes: 20, examDate: null };
  beforeEach(() => localStorage.clear());

  it('keeps the settings and the day over a reload', () => {
    const plan = TestBed.inject(DailyPlan);
    plan.configure(settings);
    plan.count('cards:A1', at(21));
    plan.count('cards:A1', at(21));
    TestBed.resetTestingModule();

    const again = TestBed.inject(DailyPlan);
    expect(again.settings()).toEqual(settings);
    expect(again.done('cards:A1', at(21, 23))).toBe(2);
  });

  it('starts every day from zero with a new list', () => {
    const plan = TestBed.inject(DailyPlan);
    plan.configure(settings);
    plan.count('cards:A1', at(21));
    plan.fix(buildPlan(input()), at(21));
    expect(plan.items(at(21))).toHaveLength(4);

    expect(plan.items(at(22, 1))).toBeNull();
    expect(plan.done('cards:A1', at(22, 1))).toBe(0);
    plan.count('cards:A1', at(22, 1));
    expect(plan.done('cards:A1', at(22, 1))).toBe(1);
    expect(plan.items(at(22, 1))).toBeNull();
  });

  it('makes a new list when the level or the time changes, not for a new exam date', () => {
    const plan = TestBed.inject(DailyPlan);
    plan.configure(settings);
    plan.fix(buildPlan(input()), at(21));
    plan.configure({ ...settings, examDate: '2027-02-01' });
    expect(plan.items(at(21))).not.toBeNull();
    plan.configure({ ...settings, minutes: 45 });
    expect(plan.items(at(21))).toBeNull();
  });

  it('counts finished lessons and answered mistakes', () => {
    const plan = TestBed.inject(DailyPlan);
    TestBed.inject(LessonProgress).record(
      lessonKey('grammar', 'A1', 'plural'),
      5,
      6,
    );
    expect(plan.done('grammar:A1:plural')).toBe(1);

    const mistakes = TestBed.inject(Mistakes);
    mistakes.add({
      source: 'articles',
      level: 'A1',
      yours: 'der',
      task: {
        type: 'fill',
        prompt: '___ Haus',
        answers: ['das'],
        explain: { en: '', bn: '' },
      },
    });
    expect(plan.done('mistakes:A1')).toBe(0);
    const [{ id }] = mistakes.ofLevel('A1');
    mistakes.answer(id, false, 'die');
    mistakes.answer(id, true, 'das');
    expect(plan.done('mistakes:A1')).toBe(2);
  });

  it('moves a plan made before logging in to the account, unless it has one', () => {
    const plan = TestBed.inject(DailyPlan);
    plan.configure(settings);
    plan.count('cards:A1');
    plan.use('u1');
    expect(plan.settings()).toEqual(settings);
    expect(plan.done('cards:A1')).toBe(1);

    plan.use(null);
    expect(plan.settings()).toBeNull();
    plan.configure({ ...settings, minutes: 60 });
    plan.use('u1');
    expect(plan.settings()?.minutes).toBe(20);
  });

  it('can be removed', () => {
    const plan = TestBed.inject(DailyPlan);
    plan.configure(settings);
    plan.configure(null);
    expect(plan.settings()).toBeNull();
  });

  it('starts empty when the stored data is broken', () => {
    localStorage.setItem('ds.plan.v1', '[1,');
    expect(TestBed.inject(DailyPlan).settings()).toBeNull();
  });
});
