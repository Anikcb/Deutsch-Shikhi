import { TestBed } from '@angular/core/testing';
import {
  Attempt,
  ExamAttempts,
  MockExam,
  examSection,
  examSkills,
  sectionItems,
  sectionScore,
} from './mock-exam';

const text = (en: string) => ({ en, bn: en });
const question = (task: string, answer: number) => ({
  task,
  type: 'choice' as const,
  prompt: task,
  options: ['a', 'b'],
  answer,
  explain: text('…'),
});

const EXAM: MockExam = {
  slug: 'm1',
  level: 'A1',
  title: text('Mock'),
  summary: text('…'),
  minutes: { listening: 20, reading: 25, writing: 20 },
  parts: [
    {
      skill: 'listening',
      number: 1,
      instruction: text('Listen'),
      plays: 2,
      tasks: [{ id: 'hoeren', lines: [{ voice: 'female', de: 'Hallo!' }] }],
    },
    {
      skill: 'reading',
      number: 1,
      instruction: text('Read'),
      tasks: [
        { id: 'brief', texts: [{ de: 'Liebe Mina' }] },
        { id: 'schild', texts: [{ label: 'An der Tür', de: 'Offen' }] },
      ],
    },
    {
      skill: 'writing',
      number: 1,
      instruction: text('Fill in'),
      tasks: [{ id: 'formular', texts: [{ de: 'Omar ist Koch.' }] }],
    },
    {
      skill: 'writing',
      number: 2,
      instruction: text('Write'),
      tasks: [
        {
          id: 'nachricht',
          texts: [{ de: 'Schreiben Sie.' }],
          points: ['Warum?'],
          words: 30,
          model: [{ de: 'Hallo!', ...text('Hello!') }],
          checks: [
            { ...text('Reason'), points: 2 },
            { ...text('Greeting'), points: 1 },
          ],
        },
      ],
    },
  ],
  questions: [
    question('hoeren', 0),
    question('brief', 1),
    question('brief', 0),
    question('schild', 1),
    {
      task: 'formular',
      type: 'fill',
      prompt: 'Beruf: ___',
      answers: ['Koch'],
      explain: text('…'),
    },
  ],
};

describe('examSkills', () => {
  it('lists the skills of the exam in exam order', () => {
    expect(examSkills(EXAM)).toEqual(['listening', 'reading', 'writing']);
    const reversed = { ...EXAM, parts: [...EXAM.parts].reverse() };
    expect(examSkills(reversed)).toEqual(['listening', 'reading', 'writing']);
  });
});

describe('examSection', () => {
  it('groups the questions of one skill by task and numbers them from 1', () => {
    const [part] = examSection(EXAM, 'reading');

    expect(
      part.tasks.map((t) => [
        t.task.id,
        t.questions.map((q) => [q.number, q.index]),
      ]),
    ).toEqual([
      [
        'brief',
        [
          [1, 1],
          [2, 2],
        ],
      ],
      ['schild', [[3, 3]]],
    ]);
  });
});

describe('sectionScore', () => {
  it('counts right answers of the skill only; a missing answer is wrong', () => {
    const answers = { 0: 0, 1: 1, 2: 1 };
    expect(sectionScore(EXAM, 'reading', { answers })).toEqual({
      right: 1,
      total: 3,
    });
    expect(sectionScore(EXAM, 'listening', { answers }).right).toBe(1);
  });

  it('adds typed answers and the points the learner ticked', () => {
    expect(
      sectionScore(EXAM, 'writing', {
        answers: { 4: ' koch ' },
        ticked: ['nachricht:0'],
      }),
    ).toEqual({ right: 3, total: 4 });
    expect(sectionScore(EXAM, 'writing', { answers: {} }).right).toBe(0);
  });
});

describe('sectionItems', () => {
  it('counts a typed answer or a message only when something is in it', () => {
    const done = (answers: Attempt['answers'], text: string) =>
      sectionItems(EXAM, 'writing', { answers, texts: { nachricht: text } });
    expect(done({ 4: ' ' }, '  ')).toEqual({ answered: 0, total: 2 });
    expect(done({ 4: 'Koch' }, 'Hallo')).toEqual({ answered: 2, total: 2 });
  });
});

describe('ExamAttempts', () => {
  const attempt: Attempt = {
    skills: ['reading'],
    step: 0,
    deadline: 1000,
    answers: { 1: 1 },
    plays: {},
  };
  beforeEach(() => localStorage.clear());

  it('keeps an attempt over a reload until it is removed', () => {
    TestBed.inject(ExamAttempts).save('A1:m1', attempt);
    TestBed.resetTestingModule();

    const attempts = TestBed.inject(ExamAttempts);
    expect(attempts.get('A1:m1')).toEqual(attempt);
    attempts.remove('A1:m1');
    TestBed.resetTestingModule();
    expect(TestBed.inject(ExamAttempts).get('A1:m1')).toBeUndefined();
  });

  it('starts empty when the stored data is broken', () => {
    localStorage.setItem('ds.exams.v1', '{oops');
    expect(TestBed.inject(ExamAttempts).get('A1:m1')).toBeUndefined();
  });
});
