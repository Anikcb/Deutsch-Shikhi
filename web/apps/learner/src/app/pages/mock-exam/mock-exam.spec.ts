import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { Mistakes } from '../../data/mistakes';
import { MockExam } from '../../data/mock-exam';
import { Speech } from '../../data/speech';
import { MockExamPage } from './mock-exam';

const text = (en: string) => ({ en, bn: en });
const question = (task: string, prompt: string, answer: number) => ({
  task,
  type: 'choice' as const,
  prompt,
  options: ['Richtig', 'Falsch'],
  answer,
  explain: text(`Because ${prompt}`),
});

const EXAM: MockExam = {
  slug: 'm1',
  level: 'A1',
  title: text('Mock exam 1'),
  summary: text('…'),
  minutes: { listening: 20, reading: 25 },
  parts: [
    {
      skill: 'listening',
      number: 1,
      instruction: text('Listen'),
      plays: 1,
      tasks: [
        { id: 'gleis', lines: [{ voice: 'female', de: 'Achtung an Gleis drei!' }] },
      ],
    },
    {
      skill: 'reading',
      number: 1,
      instruction: text('Read'),
      tasks: [{ id: 'brief', texts: [{ de: 'Liebe Mina' }] }],
    },
  ],
  questions: [
    question('gleis', 'Es ist Gleis drei.', 0),
    question('brief', 'Mina schreibt.', 1),
    question('brief', 'Mina liest.', 0),
  ],
};

describe('MockExamPage', () => {
  const speech = {
    supported: true,
    speaking: signal(false),
    speakAll: vi.fn(),
    stop: vi.fn(),
  };
  let fixture: ComponentFixture<MockExamPage>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date('2026-12-21T10:00:00Z'),
    });
    localStorage.clear();
    vi.clearAllMocks();
    speech.supported = true;
    speech.speaking.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Speech, useValue: speech },
      ],
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  async function open() {
    fixture = TestBed.createComponent(MockExamPage);
    fixture.componentRef.setInput('code', 'A1');
    fixture.componentRef.setInput('slug', 'm1');
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/content/levels/A1/tests/m1')
      .flush(EXAM);
    await fixture.whenStable();
  }

  const find = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    );
  async function click(name: string) {
    const button = find(name);
    if (!button) throw new Error(`No button "${name}"`);
    button.click();
    await fixture.whenStable();
  }
  async function answer(prompt: string, option: string) {
    const set = Array.from(el().querySelectorAll('fieldset')).find((f) =>
      f.textContent?.includes(prompt),
    );
    const label = Array.from(set?.querySelectorAll('label') ?? []).find((l) =>
      l.textContent?.includes(option),
    );
    if (!label) throw new Error(`No answer "${option}" for "${prompt}"`);
    label.querySelector('input')?.click();
    await fixture.whenStable();
  }
  async function pass(seconds: number) {
    vi.advanceTimersByTime(seconds * 1000);
    await fixture.whenStable();
  }

  it('runs Hören, then Lesen, and shows the result with explanations', async () => {
    await open();
    await click('Start the full exam');
    expect(el().querySelector('.clock')?.textContent).toContain('20:00');
    expect(el().textContent).not.toContain('Achtung an Gleis drei!');
    await answer('Es ist Gleis drei.', 'Richtig');
    await click('Finish Hören');

    // Lesen waits for the learner, so its time does not run yet.
    await pass(600);
    await click('Start Lesen');
    expect(el().querySelector('.clock')?.textContent).toContain('25:00');
    await answer('Mina schreibt.', 'Richtig');
    await answer('Mina liest.', 'Richtig');
    await click('Finish Lesen');

    expect(el().querySelector('.score')?.textContent).toContain('2 / 3');
    expect(el().textContent).toContain('67 %');
    expect(el().textContent).toContain('Because Mina schreibt.');
    expect(el().textContent).toContain('Achtung an Gleis drei!');
    expect(
      TestBed.inject(LessonProgress).get(lessonKey('tests', 'A1', 'm1')),
    ).toMatchObject({ best: 2, total: 3 });
  });

  it('puts wrong answers in the notebook at the end, but not unanswered questions', async () => {
    await open();
    const mistakes = TestBed.inject(Mistakes);
    await click('Only Lesen');
    await answer('Mina schreibt.', 'Richtig');
    expect(mistakes.ofLevel('A1')).toEqual([]); // may still be changed
    await pass(25 * 60);

    expect(mistakes.ofLevel('A1')).toMatchObject([
      {
        source: 'tests',
        slug: 'm1',
        yours: 'Richtig',
        task: { type: 'choice', prompt: 'Mina schreibt.' },
        material: { kind: 'text', lines: [{ de: 'Liebe Mina' }] },
      },
    ]);
  });

  it('ends the section when the time is up', async () => {
    await open();
    await click('Only Lesen');
    await answer('Mina liest.', 'Richtig');
    await pass(24 * 60);
    expect(el().querySelector('.clock')?.textContent).toContain('1:00');
    await pass(60);

    expect(el().querySelector('.score')?.textContent).toContain('1 / 2');
    // Half an exam is practice; only the full exam counts as a result.
    expect(
      TestBed.inject(LessonProgress).get(lessonKey('tests', 'A1', 'm1')),
    ).toBeUndefined();
  });

  it('plays a recording only as often as the exam allows', async () => {
    await open();
    await click('Only Hören');
    await click('Play');

    expect(speech.speakAll).toHaveBeenCalledTimes(1);
    expect(speech.speakAll.mock.calls[0][0]).toEqual([
      { voice: 'female', text: 'Achtung an Gleis drei!' },
    ]);
    // A voice that never starts must not cost the learner a play.
    expect(find('Play')?.disabled).toBe(false);

    const started = speech.speakAll.mock.calls[0][3] as () => void;
    started();
    await fixture.whenStable();
    expect(find('Play')?.disabled).toBe(true);
  });

  it('does not let a second recording cut off the first', async () => {
    await open();
    await click('Only Hören');
    speech.speaking.set(true);
    await fixture.whenStable();
    expect(find('Play')?.disabled).toBe(true);
  });

  it('asks before finishing with unanswered questions', async () => {
    await open();
    await click('Only Lesen');
    await answer('Mina liest.', 'Richtig');
    await click('Finish Lesen');
    expect(el().textContent).toContain('1 question has no answer');
    await click('Keep working');
    expect(el().querySelector('.score')).toBeNull();
    await click('Finish Lesen');
    await click('Finish anyway');
    expect(el().querySelector('.score')).not.toBeNull();
  });

  it('continues after a reload with the same answers and time', async () => {
    await open();
    await click('Only Lesen');
    await answer('Mina liest.', 'Richtig');
    fixture.destroy();
    vi.advanceTimersByTime(5 * 60_000);

    await open();
    expect(el().querySelector('.clock')?.textContent).toContain('20:00');
    expect(el().querySelectorAll('input:checked')).toHaveLength(1);

    fixture.destroy();
    vi.advanceTimersByTime(60 * 60_000);
    await open();
    expect(el().querySelector('.score')?.textContent).toContain('1 / 2');
    await click('Take it again');
    expect(find('Start the full exam')).toBeDefined();
  });

  it('offers only Lesen where the browser cannot read aloud', async () => {
    speech.supported = false;
    await open();
    expect(find('Start the full exam')).toBeUndefined();
    expect(find('Only Hören')).toBeUndefined();
    expect(find('Only Lesen')).toBeDefined();
  });
});
