import { TestBed } from '@angular/core/testing';
import { Exercise, ExerciseAnswer } from '../data/lessons';
import { ExerciseSet } from './exercise-set';

const EXERCISES: Exercise[] = [
  {
    type: 'choice',
    prompt: 'Ich ___ Studentin.',
    options: ['bin', 'bist'],
    answer: 0,
    explain: { en: 'ich → **bin**', bn: 'ich → **bin**' },
  },
  {
    type: 'fill',
    prompt: 'Wir ___ in Berlin.',
    answers: ['sind'],
    explain: { en: 'wir → sind', bn: 'wir → sind' },
  },
];

describe('ExerciseSet', () => {
  async function create() {
    const fixture = TestBed.createComponent(ExerciseSet);
    fixture.componentRef.setInput('exercises', EXERCISES);
    const completed: { score: number; total: number }[] = [];
    fixture.componentInstance.completed.subscribe((r) => completed.push(r));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (selector: string, text?: string) => {
      const target = Array.from(
        el.querySelectorAll<HTMLElement>(selector),
      ).find((b) => text === undefined || b.textContent?.trim() === text);
      if (!target) throw new Error(`${selector} "${text}" missing`);
      target.click();
      await fixture.whenStable();
    };
    return { fixture, el, completed, click };
  }

  it('explains a wrong choice and shows the right answer in the gap', async () => {
    const { el, click } = await create();

    await click('.option', 'bist');

    expect(el.querySelector('.feedback')?.textContent).toContain(
      'The answer is: bin',
    );
    expect(el.querySelector('.feedback b')?.textContent).toBe('bin');
    expect(el.querySelector('.gap')?.textContent?.trim()).toBe('bin');
    expect(el.querySelector('.option.wrong')?.textContent?.trim()).toBe('bist');
  });

  it('reports every answer with what was picked or typed', async () => {
    const { fixture, el, click } = await create();
    const answers: ExerciseAnswer[] = [];
    fixture.componentInstance.answered.subscribe((a) => answers.push(a));

    await click('.option', 'bist');
    await click('.feedback .btn');
    const input = el.querySelector<HTMLInputElement>('.fill input');
    if (!input) throw new Error('answer box missing');
    input.value = ' sind ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));

    expect(answers).toEqual([
      { exercise: EXERCISES[0], right: false, yours: 'bist' },
      { exercise: EXERCISES[1], right: true, yours: 'sind' },
    ]);
  });

  it('asks a single question without a counter or a score', async () => {
    const { fixture, el, completed, click } = await create();
    fixture.componentRef.setInput('exercises', [EXERCISES[0]]);
    fixture.componentRef.setInput('single', true);
    await fixture.whenStable();
    expect(el.querySelector('.counter')).toBeNull();

    await click('.option', 'bin');
    await click('.feedback .btn', 'Next');

    expect(completed).toEqual([{ score: 1, total: 1 }]);
    expect(el.querySelector('.score')).toBeNull();
  });

  it('checks a typed answer and emits the score after the last exercise', async () => {
    const { fixture, el, completed, click } = await create();
    await click('.option', 'bin');
    await click('.feedback .btn');

    const input = el.querySelector<HTMLInputElement>('.fill input');
    if (!input) throw new Error('answer box missing');
    input.value = 'Sind';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(el.querySelector('.feedback')?.textContent).toContain('Richtig');

    await click('.feedback .btn');

    expect(completed).toEqual([{ score: 2, total: 2 }]);
    expect(el.querySelector('.score')?.textContent).toContain('2 / 2');
  });
});
