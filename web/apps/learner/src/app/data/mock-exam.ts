import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  Exercise,
  LessonText,
  SpeakingCard,
  SpokenSentence,
  isCorrect,
} from './lessons';

/** A mock exam from the Content service; see content-samples/tests/tests.schema.json. */
export interface MockExam {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  minutes: Partial<Record<ExamSkill, number>>;
  parts: ExamPart[];
  questions: ExamQuestion[];
  needsReview?: string[];
}

/** In the order they are taken. */
const SKILLS = ['listening', 'reading', 'writing', 'speaking'] as const;
export type ExamSkill = (typeof SKILLS)[number];

export interface ExamPart {
  skill: ExamSkill;
  /** Teil 1, Teil 2, … within the skill. */
  number: number;
  instruction: LessonText;
  /** Listening only: how often each recording may be played. */
  plays?: number;
  tasks: ExamTask[];
}

/** A point on the learner's own checklist. */
export interface ExamCheck extends LessonText {
  points: number;
}

/**
 * One recording (lines) or one or more texts, with the questions that name its id. A task with
 * checks (a message to write, something to say) has no question: the learner compares the
 * answer with the model.
 */
export interface ExamTask {
  id: string;
  lines?: { voice: 'female' | 'male'; de: string }[];
  texts?: { label?: string; de: string }[];
  /** A message: what it must be about, and about how many words it should have. */
  points?: string[];
  words?: number;
  /** Speaking: as on a card of the speaking practice. */
  task?: LessonText;
  cues?: string[];
  partner?: SpeakingCard['partner'];
  model?: SpokenSentence[];
  checks?: ExamCheck[];
}

export type ExamQuestion = Exercise & { task: string };

export interface NumberedQuestion {
  question: ExamQuestion;
  /** Position in the exam's questions; answers are kept under it. */
  index: number;
  /** Number shown to the learner, from 1 in each skill. */
  number: number;
}

export interface SectionPart {
  part: ExamPart;
  tasks: { task: ExamTask; questions: NumberedQuestion[] }[];
}

/** The skills an exam tests, in the order they are taken. */
export const examSkills = (exam: MockExam): ExamSkill[] =>
  SKILLS.filter((skill) => exam.parts.some((part) => part.skill === skill));

/** One skill's parts, each task with its own questions. */
export function examSection(exam: MockExam, skill: ExamSkill): SectionPart[] {
  let number = 0;
  return exam.parts
    .filter((part) => part.skill === skill)
    .map((part) => ({
      part,
      tasks: part.tasks.map((task) => ({
        task,
        questions: exam.questions
          .map((question, index) => ({ question, index }))
          .filter(({ question }) => question.task === task.id)
          .map((q) => ({ ...q, number: ++number })),
      })),
    }));
}

/** Chosen options or typed answers by question index. */
export type Answers = Record<number, number | string>;

export const isRight = (
  question: ExamQuestion,
  answer: number | string | undefined,
): boolean => answer !== undefined && isCorrect(question, answer);

/** How a ticked check is kept in an attempt. */
export const checkKey = (task: ExamTask, check: number) =>
  `${task.id}:${check}`;

const sectionTasks = (exam: MockExam, skill: ExamSkill) =>
  examSection(exam, skill).flatMap((p) => p.tasks);

/** The tasks of a skill the learner compares with a model answer. */
export const ownTasks = (exam: MockExam, skill: ExamSkill): ExamTask[] =>
  sectionTasks(exam, skill)
    .map((t) => t.task)
    .filter((task) => task.checks);

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

/** Points in one skill: one for each right answer, and those of the ticked checks. */
export function sectionScore(
  exam: MockExam,
  skill: ExamSkill,
  { answers, ticked = [] }: Pick<Attempt, 'answers' | 'ticked'>,
): { right: number; total: number } {
  const questions = sectionTasks(exam, skill).flatMap((t) => t.questions);
  const checks = ownTasks(exam, skill).flatMap((task) =>
    (task.checks ?? []).map(({ points }, i) => ({
      points,
      ticked: ticked.includes(checkKey(task, i)),
    })),
  );
  return {
    right:
      questions.filter((q) => isRight(q.question, answers[q.index])).length +
      sum(checks.filter((c) => c.ticked).map((c) => c.points)),
    total: questions.length + sum(checks.map((c) => c.points)),
  };
}

/** How much of a section has an answer; `recorded` says so for speaking tasks. */
export function sectionItems(
  exam: MockExam,
  skill: ExamSkill,
  { answers, texts = {} }: Pick<Attempt, 'answers' | 'texts'>,
  recorded: (task: string) => boolean = () => false,
): { answered: number; total: number } {
  const done = [
    ...sectionTasks(exam, skill)
      .flatMap((t) => t.questions)
      .map((q) => String(answers[q.index] ?? '').trim() !== ''),
    ...ownTasks(exam, skill).map((task) =>
      skill === 'speaking' ? recorded(task.id) : !!texts[task.id]?.trim(),
    ),
  ];
  return { answered: done.filter(Boolean).length, total: done.length };
}

/** An exam the learner started; it is over once `step` has passed the last skill. */
export interface Attempt {
  skills: ExamSkill[];
  step: number;
  /** When the running section ends (ms since epoch); null until the learner starts it. */
  deadline: number | null;
  answers: Answers;
  /** How often each recording was played, by task id. */
  plays: Record<string, number>;
  /** Messages the learner wrote, by task id. */
  texts?: Record<string, string>;
  /** Checks the learner ticked for their own answers (see checkKey). */
  ticked?: string[];
  /** True once the learner has compared their own answers with the models. */
  graded?: boolean;
}

const STORAGE_KEY = 'ds.exams.v1';

/** Started and finished attempts on this device, so a reload does not lose an exam. */
@Injectable({ providedIn: 'root' })
export class ExamAttempts {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly attempts = signal<Record<string, Attempt>>(this.read());

  get(key: string): Attempt | undefined {
    return this.attempts()[key];
  }

  save(key: string, attempt: Attempt): void {
    this.attempts.update((all) => ({ ...all, [key]: attempt }));
    this.write();
  }

  remove(key: string): void {
    this.attempts.update((all) =>
      Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)),
    );
    this.write();
  }

  private read(): Record<string, Attempt> {
    if (!this.browser) return {};
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<
        string,
        Attempt
      >;
    } catch {
      return {};
    }
  }

  private write(): void {
    if (!this.browser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.attempts()));
    } catch {
      // Storage can be full or blocked; the attempt then lasts for this visit only.
    }
  }
}
