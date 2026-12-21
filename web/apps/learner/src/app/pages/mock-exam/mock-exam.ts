import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { lessonUrl, rightAnswer } from '../../data/lessons';
import { findLevel } from '../../data/levels';
import {
  Answers,
  Attempt,
  ExamAttempts,
  ExamPart,
  ExamSkill,
  ExamTask,
  MockExam,
  NumberedQuestion,
  examSection,
  examSkills,
  isRight,
  ownTasks,
  sectionItems,
  sectionScore,
} from '../../data/mock-exam';
import { Mistakes } from '../../data/mistakes';
import { Recorder } from '../../data/recorder';
import { Speech } from '../../data/speech';
import { Icon } from '../../shared/icon';
import { OwnTask } from './own-task';

const RATE = 0.9;
/** Share of points the A1 to B1 exams ask for, in percent. */
const PASS = 60;

const SKILLS: Record<ExamSkill, { de: string; bn: string }> = {
  listening: { de: 'Hören', bn: 'শোনা' },
  reading: { de: 'Lesen', bn: 'পড়া' },
  writing: { de: 'Schreiben', bn: 'লেখা' },
  speaking: { de: 'Sprechen', bn: 'বলা' },
};

/**
 * One timed mock exam: Hören, Lesen, Schreiben and Sprechen, each with its own clock. Then the
 * learner compares their message and spoken answers with the models, and at the end comes the
 * score with an explanation for every question. The attempt is kept on the device, and the clock
 * keeps running while the page is closed, as it would in the exam room.
 */
@Component({
  selector: 'ds-mock-exam',
  imports: [RouterLink, Icon, NgTemplateOutlet, OwnTask],
  templateUrl: './mock-exam.html',
  styleUrl: './mock-exam.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MockExamPage {
  /** Bound from the :code and :slug route parameters. */
  readonly code = input<string>();
  readonly slug = input<string>();

  protected readonly speech = inject(Speech);
  private readonly attempts = inject(ExamAttempts);
  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  private readonly injector = inject(Injector);
  protected readonly skillNames = SKILLS;
  protected readonly pass = PASS;
  protected readonly isRight = isRight;
  protected readonly rightAnswer = rightAnswer;

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly exam = httpResource<MockExam>(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug ? lessonUrl('tests', level.code, slug) : undefined;
  });

  private readonly key = computed(() =>
    lessonKey('tests', this.level()?.code ?? '', this.slug()),
  );
  protected readonly attempt = computed(() => this.attempts.get(this.key()));
  /** The skill being taken or waiting to be started; undefined when the exam is over. */
  protected readonly skill = computed<ExamSkill | undefined>(() => {
    const attempt = this.attempt();
    return attempt?.skills[attempt.step];
  });
  protected readonly section = computed(() => {
    const skill = this.skill();
    return skill && this.exam.hasValue()
      ? examSection(this.exam.value(), skill)
      : [];
  });
  /** What the exam has, and what of it this browser can do: Hören needs a voice. */
  protected readonly skills = computed(() =>
    this.exam.hasValue() ? examSkills(this.exam.value()) : [],
  );
  protected readonly possible = computed(() =>
    this.skills().filter((s) => s !== 'listening' || this.speech.supported),
  );
  protected readonly minutes = computed(() =>
    this.skills().reduce((sum, skill) => sum + this.minutesOf(skill), 0),
  );

  /**
   * One microphone per speaking task, so every answer can be heard again after the exam. The
   * recordings live as long as this page.
   */
  private readonly recorders = computed(() => {
    const tasks = this.exam.hasValue()
      ? ownTasks(this.exam.value(), 'speaking')
      : [];
    return new Map(
      tasks.map((task) => {
        const own = Injector.create({
          providers: [{ provide: Recorder }],
          parent: this.injector,
        });
        this.destroyRef.onDestroy(() => own.destroy());
        return [task.id, own.get(Recorder)] as const;
      }),
    );
  });
  protected readonly recording = computed(() =>
    [...this.recorders().values()].some((r) => r.state() !== 'idle'),
  );

  protected readonly tally = computed(() => {
    const skill = this.skill();
    const attempt = this.attempt();
    return skill && attempt && this.exam.hasValue()
      ? sectionItems(
          this.exam.value(),
          skill,
          attempt,
          (task) => !!this.recorder(task)?.url(),
        )
      : { answered: 0, total: 0 };
  });
  /** Without a microphone nobody knows which cards were answered. */
  protected readonly countable = computed(
    () =>
      this.skill() !== 'speaking' ||
      [...this.recorders().values()].some((r) => r.supported),
  );

  private readonly now = signal(Date.now());
  private readonly secondsLeft = computed(() => {
    const deadline = this.attempt()?.deadline;
    return deadline
      ? Math.max(0, Math.ceil((deadline - this.now()) / 1000))
      : 0;
  });
  protected readonly clock = computed(() => {
    const seconds = this.secondsLeft();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });
  protected readonly hurry = computed(() => this.secondsLeft() < 5 * 60);

  /** True while the learner is asked about unanswered questions. */
  protected readonly confirming = linkedSignal({
    source: this.skill,
    computation: () => false,
  });

  /** The parts to compare with a model answer, between the last section and the result. */
  protected readonly toCheck = computed(() => {
    const attempt = this.attempt();
    if (!attempt || this.skill() || attempt.graded || !this.exam.hasValue())
      return [];
    const exam = this.exam.value();
    return attempt.skills
      .map((skill) => ({
        skill,
        ...sectionScore(exam, skill, attempt),
        parts: examSection(exam, skill).filter(({ part }) =>
          part.tasks.some((task) => task.checks),
        ),
      }))
      .filter((s) => s.parts.length);
  });

  protected readonly results = computed(() => {
    const attempt = this.attempt();
    if (
      !attempt ||
      this.skill() ||
      this.toCheck().length ||
      !this.exam.hasValue()
    )
      return null;
    const exam = this.exam.value();
    const sections = attempt.skills.map((skill) => ({
      skill,
      ...sectionScore(exam, skill, attempt),
      parts: examSection(exam, skill),
    }));
    const right = sections.reduce((sum, s) => sum + s.right, 0);
    const total = sections.reduce((sum, s) => sum + s.total, 0);
    return {
      sections,
      right,
      total,
      /** One skill alone is practice; only the full exam is a result. */
      full: attempt.skills.length === this.skills().length,
      own: attempt.skills.some((skill) => ownTasks(exam, skill).length),
      percent: Math.round((right / Math.max(1, total)) * 100),
    };
  });

  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      // Leaving the page stops the voice.
      this.speech.stop();
    });
    // The section ends by itself when its time is up, also if that was while the page was closed.
    effect(() => {
      const running = this.exam.hasValue() && !!this.attempt()?.deadline;
      if (running && this.secondsLeft() === 0)
        untracked(() => this.finishSection());
    });
  }

  protected minutesOf(skill: ExamSkill): number {
    return this.exam.hasValue() ? (this.exam.value().minutes[skill] ?? 0) : 0;
  }

  protected recorder(task: string): Recorder | undefined {
    return this.recorders().get(task);
  }

  protected start(...skills: ExamSkill[]): void {
    this.save({ skills, step: 0, deadline: null, answers: {}, plays: {} });
    this.startSection();
  }

  protected startSection(): void {
    const attempt = this.attempt();
    const skill = this.skill();
    if (!attempt || !skill || !this.exam.hasValue()) return;
    const now = Date.now();
    this.now.set(now);
    const deadline = now + this.minutesOf(skill) * 60_000;
    this.save({ ...attempt, deadline });
    this.focusHeading();
  }

  /** Keeps the option chosen or the text typed for a question. */
  protected answer(question: NumberedQuestion, answer: number | string): void {
    const attempt = this.attempt();
    if (!attempt || !this.skill()) return;
    this.confirming.set(false);
    this.save({
      ...attempt,
      answers: { ...attempt.answers, [question.index]: answer },
    });
  }

  protected write(task: ExamTask, text: string): void {
    const attempt = this.attempt();
    if (!attempt || !this.skill()) return;
    this.confirming.set(false);
    this.save({ ...attempt, texts: { ...attempt.texts, [task.id]: text } });
  }

  protected tick(key: string): void {
    const attempt = this.attempt();
    if (!attempt) return;
    const ticked = attempt.ticked ?? [];
    this.save({
      ...attempt,
      ticked: ticked.includes(key)
        ? ticked.filter((k) => k !== key)
        : [...ticked, key],
    });
  }

  protected playsLeft(part: ExamPart, task: ExamTask): number {
    return (part.plays ?? 1) - (this.attempt()?.plays[task.id] ?? 0);
  }

  protected play(part: ExamPart, task: ExamTask): void {
    if (this.speech.speaking()) return;
    // After the exam the recordings can be played freely.
    if (this.skill() && this.playsLeft(part, task) <= 0) return;
    this.speech.speakAll(
      (task.lines ?? []).map((l) => ({ text: l.de, voice: l.voice })),
      RATE,
      0,
      () => this.countPlay(task),
    );
  }

  /** Counts a play when it is heard, so a voice that fails to start costs nothing. */
  private countPlay(task: ExamTask): void {
    const attempt = this.attempt();
    if (!attempt || !this.skill()) return;
    const played = (attempt.plays[task.id] ?? 0) + 1;
    this.save({ ...attempt, plays: { ...attempt.plays, [task.id]: played } });
  }

  protected finish(): void {
    const { answered, total } = this.tally();
    if (this.countable() && answered < total) this.confirming.set(true);
    else this.finishSection();
  }

  protected finishSection(): void {
    const attempt = this.attempt();
    const level = this.level();
    if (!attempt?.deadline || !level) return;
    this.speech.stop();
    // Time can run out in the middle of an answer: what was said so far counts.
    for (const recorder of this.recorders().values()) {
      if (recorder.state() === 'asking') recorder.reset();
      else recorder.stop();
    }
    this.noteMistakes(attempt.answers);
    this.save({ ...attempt, step: attempt.step + 1, deadline: null });
    this.recordResult();
    this.focusHeading();
  }

  /** The learner has compared their own answers: the score is final. */
  protected grade(): void {
    const attempt = this.attempt();
    if (!attempt || !this.toCheck().length) return;
    this.speech.stop();
    this.save({ ...attempt, graded: true });
    this.recordResult();
    this.focusHeading();
  }

  private recordResult(): void {
    const results = this.results();
    if (results?.full)
      this.progress.record(this.key(), results.right, results.total);
  }

  /** Wrong answers of the section that ends go into the notebook; blank ones say nothing. */
  private noteMistakes(answers: Answers): void {
    if (!this.exam.hasValue()) return;
    const exam = this.exam.value();
    for (const { task, questions } of this.section().flatMap((p) => p.tasks)) {
      for (const { question, index } of questions) {
        const given = answers[index] ?? '';
        if (given === '' || isRight(question, given)) continue;
        const yours =
          question.type === 'choice'
            ? question.options[Number(given)]
            : String(given).trim();
        if (!yours) continue;
        this.mistakes.add({
          source: 'tests',
          level: exam.level,
          slug: exam.slug,
          title: exam.title,
          material: task.lines
            ? { kind: 'recording', lines: task.lines }
            : { kind: 'text', lines: task.texts ?? [] },
          task: question,
          yours,
        });
      }
    }
  }

  protected restart(): void {
    this.speech.stop();
    for (const recorder of this.recorders().values()) recorder.reset();
    this.attempts.remove(this.key());
    this.focusHeading();
  }

  private save(attempt: Attempt): void {
    this.attempts.save(this.key(), attempt);
  }

  /** Every step is a new screen: start reading at its top. */
  private focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
