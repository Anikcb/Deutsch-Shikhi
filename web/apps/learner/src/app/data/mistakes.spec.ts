import { TestBed } from '@angular/core/testing';
import { ChoiceExercise } from './lessons';
import { MAX_MISTAKES, Mistakes, NewMistake } from './mistakes';

const exercise = (prompt: string): ChoiceExercise => ({
  type: 'choice',
  prompt,
  options: ['bin', 'bist'],
  answer: 0,
  explain: { en: 'ich → bin', bn: 'ich → bin' },
});
const mistake = (prompt = 'Ich ___ da.', level = 'A1'): NewMistake => ({
  source: 'grammar',
  level,
  slug: 'sein',
  task: exercise(prompt),
  yours: 'bist',
});
/** Local times: a day begins at the learner's midnight. */
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).getTime();

describe('Mistakes', () => {
  beforeEach(() => localStorage.clear());

  it('keeps a wrong answer over a reload and counts a repeated one', () => {
    const first = TestBed.inject(Mistakes);
    first.add(mistake(), at(21, 10));
    first.add({ ...mistake(), yours: 'bin' }, at(21, 11));

    TestBed.resetTestingModule();
    const [m, ...rest] = TestBed.inject(Mistakes).ofLevel('A1');
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ times: 2, right: 0, yours: 'bin' });
  });

  it("keeps each level's mistakes apart", () => {
    const store = TestBed.inject(Mistakes);
    store.add(mistake('Ich ___ da.', 'A1'));
    store.add(mistake('Ich ___ da.', 'A2'));
    expect(store.ofLevel('A2')).toHaveLength(1);
    expect(store.ofLevel('B1')).toEqual([]);
  });

  it('tells two questions with the same prompt apart', () => {
    const store = TestBed.inject(Mistakes);
    store.add(mistake('Which one is right?'));
    store.add({
      ...mistake(),
      task: { ...exercise('Which one is right?'), options: ['ist', 'sind'] },
    });
    expect(store.ofLevel('A1')).toHaveLength(2);
  });

  it('asks again tomorrow, then three days later, then lets it go', () => {
    const store = TestBed.inject(Mistakes);
    store.add(mistake(), at(21, 22));
    const [{ id }] = store.due('A1', at(21, 22));

    expect(store.answer(id, true, 'bin', at(21, 22))).toBe('kept');
    expect(store.due('A1', at(21, 23))).toEqual([]);
    // Early the next morning counts as tomorrow, although 24 hours have not passed.
    expect(store.due('A1', at(22, 6))).toHaveLength(1);

    expect(store.answer(id, true, 'bin', at(22, 6))).toBe('kept');
    expect(store.due('A1', at(24, 23))).toEqual([]);
    expect(store.due('A1', at(25, 1))).toHaveLength(1);

    expect(store.answer(id, true, 'bin', at(25, 9))).toBe('fixed');
    expect(store.ofLevel('A1')).toEqual([]);
  });

  it('starts over when the answer is wrong again', () => {
    const store = TestBed.inject(Mistakes);
    store.add(mistake(), at(21, 10));
    const [{ id }] = store.ofLevel('A1');
    store.answer(id, true, 'bin', at(21, 10));
    store.answer(id, false, 'bist', at(22, 10));
    expect(store.due('A1', at(22, 10))).toMatchObject([
      { right: 0, times: 2, yours: 'bist' },
    ]);
  });

  it('can be told to forget a mistake', () => {
    const store = TestBed.inject(Mistakes);
    store.add(mistake());
    store.remove(store.ofLevel('A1')[0].id);
    expect(store.ofLevel('A1')).toEqual([]);
  });

  it('drops the oldest when the notebook is full', () => {
    const store = TestBed.inject(Mistakes);
    for (let i = 0; i <= MAX_MISTAKES; i++)
      store.add(mistake(`Frage ${i} ___`), i);
    const prompts = store.ofLevel('A1').map((m) => m.id);
    expect(prompts).toHaveLength(MAX_MISTAKES);
    expect(prompts.some((id) => id.includes('Frage 0 '))).toBe(false);
  });

  it('moves mistakes made before logging in to the account, and hides them after', () => {
    const store = TestBed.inject(Mistakes);
    store.add(mistake('Gast ___'));
    store.use('u1');
    store.add(mistake('Konto ___'));
    expect(store.ofLevel('A1')).toHaveLength(2);

    store.use(null);
    expect(store.ofLevel('A1')).toEqual([]);
    store.use('u2');
    expect(store.ofLevel('A1')).toEqual([]);
    store.use('u1');
    expect(store.ofLevel('A1')).toHaveLength(2);
  });

  it('starts empty when the stored data is broken', () => {
    localStorage.setItem('ds.mistakes.v1', '{oops');
    expect(TestBed.inject(Mistakes).ofLevel('A1')).toEqual([]);
  });
});
