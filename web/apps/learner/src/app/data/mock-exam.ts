import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ChoiceExercise, LessonText } from './lessons';

/** A mock exam from the Content service; see content-samples/tests/tests.schema.json. */
export interface MockExam {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  minutes: Record<ExamSkill, number>;
  parts: ExamPart[];
  questions: ExamQuestion[];
  needsReview?: string[];
}

export type ExamSkill = 'listening' | 'reading';

export interface ExamPart {
  skill: ExamSkill;
  /** Teil 1, Teil 2, … within the skill. */
  number: number;
  instruction: LessonText;
  /** Listening only: how often each recording may be played. */
  plays?: number;
  tasks: ExamTask[];
}

/** One recording (lines) or one or more texts, with the questions that name its id. */
export interface ExamTask {
  id: string;
  lines?: { voice: 'female' | 'male'; de: string }[];
  texts?: { label?: string; de: string }[];
}

export interface ExamQuestion extends ChoiceExercise {
  task: string;
}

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

/** Chosen options by question index. */
export type Answers = Record<number, number>;

export function sectionScore(
  exam: MockExam,
  skill: ExamSkill,
  answers: Answers,
): { right: number; answered: number; total: number } {
  const questions = examSection(exam, skill).flatMap((p) =>
    p.tasks.flatMap((t) => t.questions),
  );
  return {
    right: questions.filter((q) => answers[q.index] === q.question.answer)
      .length,
    answered: questions.filter((q) => answers[q.index] !== undefined).length,
    total: questions.length,
  };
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
