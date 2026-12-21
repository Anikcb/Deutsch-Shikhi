import { TestBed } from '@angular/core/testing';
import { LessonProgress, lessonKey } from './lesson-progress';
import { Passport } from './passport';
import { ReviewStore } from './review-store';

describe('LessonProgress', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the best score and the first completion date', () => {
    const progress = TestBed.inject(LessonProgress);
    const key = lessonKey('grammar', 'A1', 'plural');

    progress.record(key, 6, 6, new Date('2026-11-01T10:00:00Z'));
    progress.record(key, 3, 6, new Date('2026-11-05T10:00:00Z'));

    expect(progress.get(key)).toEqual({
      best: 6,
      total: 6,
      completedAt: '2026-11-01T10:00:00.000Z',
    });
    expect(progress.finished()).toEqual({ grammar: 1 });
  });
});

describe('Passport', () => {
  beforeEach(() => localStorage.clear());

  it('stamps milestones from flashcards and lessons', () => {
    const cards = TestBed.inject(ReviewStore);
    const lessons = TestBed.inject(LessonProgress);
    cards.set('A1:noun:Haus', { due: 0, interval: 3, reps: 2 });
    lessons.record(lessonKey('grammar', 'A1', 'plural'), 6, 6);
    lessons.record(lessonKey('listening', 'A1', 'im-cafe'), 2, 4);

    const stamps = TestBed.inject(Passport).stamps();
    const earned = stamps.filter((s) => s.earned).map((s) => s.code);

    expect(earned).toEqual(['FRA', 'HAM', 'LEJ', 'BRE']);
    expect(stamps.find((s) => s.code === 'CGN')?.value).toBe(1);
  });

  it('does not count a word saved for later as reviewed', () => {
    TestBed.inject(ReviewStore).set('A1:noun:Haus', {
      due: 0,
      interval: 0,
      reps: 0,
    });

    expect(TestBed.inject(Passport).stats().reviewed).toBe(0);
  });

  it('celebrates a stamp earned during the visit, not the ones from before', async () => {
    TestBed.inject(LessonProgress).record(
      lessonKey('grammar', 'A1', 'plural'),
      2,
      6,
    );
    const passport = TestBed.inject(Passport);
    TestBed.tick();
    expect(passport.latest()).toBeNull();

    TestBed.inject(LessonProgress).record(
      lessonKey('listening', 'A1', 'im-cafe'),
      4,
      4,
    );
    TestBed.tick();

    expect(passport.latest()?.code).toBe('LEJ');
    expect(
      JSON.parse(localStorage.getItem('ds.passport.v1') ?? '{}'),
    ).toHaveProperty('hamburg');
  });
});
