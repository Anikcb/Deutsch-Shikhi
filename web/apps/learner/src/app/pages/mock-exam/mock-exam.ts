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
import { lessonUrl } from '../../data/lessons';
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
  sectionScore,
} from '../../data/mock-exam';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { Icon } from '../../shared/icon';

const RATE = 0.9;
/** Share of points the A1 to B1 exams ask for, in percent. */
const PASS = 60;

const SKILLS: Record<ExamSkill, { de: string; bn: string }> = {
  listening: { de: 'Hören', bn: 'শোনা' },
  reading: { de: 'Lesen', bn: 'পড়া' },
};

/**
 * One timed mock exam: Hören, then Lesen, each with its own clock, and at the end the score
 * with an explanation for every question. The attempt is kept on the device, and the clock
 * keeps running while the page is closed, as it would in the exam room.
 */
@Component({
  selector: 'ds-mock-exam',
  imports: [RouterLink, Icon, NgTemplateOutlet],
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
  protected readonly tally = computed(() => {
    const skill = this.skill();
    return skill && this.exam.hasValue()
      ? sectionScore(this.exam.value(), skill, this.attempt()?.answers ?? {})
      : { right: 0, answered: 0, total: 0 };
  });

  private readonly now = signal(Date.now());
  private readonly secondsLeft = computed(() => {
    const deadline = this.attempt()?.deadline;
    return deadline ? Math.max(0, Math.ceil((deadline - this.now()) / 1000)) : 0;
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

  protected readonly results = computed(() => {
    const attempt = this.attempt();
    if (!attempt || this.skill() || !this.exam.hasValue()) return null;
    const exam = this.exam.value();
    const sections = attempt.skills.map((skill) => ({
      skill,
      ...sectionScore(exam, skill, attempt.answers),
      parts: examSection(exam, skill),
    }));
    const right = sections.reduce((sum, s) => sum + s.right, 0);
    const total = sections.reduce((sum, s) => sum + s.total, 0);
    return {
      sections,
      right,
      total,
      percent: Math.round((right / Math.max(1, total)) * 100),
    };
  });

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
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
    const minutes = this.exam.value().minutes[skill];
    this.save({ ...attempt, deadline: now + minutes * 60_000 });
    this.focusHeading();
  }

  protected choose(question: NumberedQuestion, option: number): void {
    const attempt = this.attempt();
    if (!attempt || !this.skill()) return;
    this.confirming.set(false);
    this.save({
      ...attempt,
      answers: { ...attempt.answers, [question.index]: option },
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
    if (answered < total) this.confirming.set(true);
    else this.finishSection();
  }

  protected finishSection(): void {
    const attempt = this.attempt();
    const level = this.level();
    if (!attempt?.deadline || !level) return;
    this.speech.stop();
    this.noteMistakes(attempt.answers);
    this.save({ ...attempt, step: attempt.step + 1, deadline: null });
    const results = this.results();
    // Only the full exam is a result; one skill alone is practice.
    if (results && attempt.skills.length > 1)
      this.progress.record(this.key(), results.right, results.total);
    this.focusHeading();
  }

  /** Wrong answers of the section that ends go into the notebook; blank ones say nothing. */
  private noteMistakes(answers: Answers): void {
    if (!this.exam.hasValue()) return;
    const exam = this.exam.value();
    for (const { task, questions } of this.section().flatMap((p) => p.tasks)) {
      for (const { question, index } of questions) {
        const chosen = answers[index];
        if (chosen === undefined || chosen === question.answer) continue;
        this.mistakes.add({
          source: 'tests',
          level: exam.level,
          slug: exam.slug,
          title: exam.title,
          material: task.lines
            ? { kind: 'recording', lines: task.lines }
            : { kind: 'text', lines: task.texts ?? [] },
          task: question,
          yours: question.options[chosen],
        });
      }
    }
  }

  protected restart(): void {
    this.speech.stop();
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
