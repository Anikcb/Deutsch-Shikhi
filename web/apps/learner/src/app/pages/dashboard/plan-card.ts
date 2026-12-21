import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { AccountSync } from '../../data/account-sync';
import { CurrentLevel } from '../../data/current-level';
import {
  DailyPlan,
  PLAN_MINUTES,
  PlanInput,
  PlanItem,
  PlanKind,
  PlanLessonKind,
  buildPlan,
  dayKey,
  dayNumber,
  daysUntil,
  pace,
} from '../../data/daily-plan';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { LessonSummary, LessonText, lessonsUrl } from '../../data/lessons';
import { LEVELS, Level, findLevel } from '../../data/levels';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { Icon } from '../../shared/icon';

const bengali = new Intl.NumberFormat('bn-BD');

/** What to do, for everything that is not a lesson with a title of its own. */
const TASKS: Record<
  Exclude<PlanKind, PlanLessonKind>,
  { path: string; text: (n: number) => LessonText }
> = {
  cards: {
    path: 'flashcards',
    text: (n) => ({
      en: `Review ${n} words`,
      bn: `${bengali.format(n)}টি শব্দ রিভিউ করুন`,
    }),
  },
  mistakes: {
    path: 'mistakes',
    text: (n) => ({
      en: `Practise ${n} ${n === 1 ? 'mistake' : 'mistakes'}`,
      bn: `${bengali.format(n)}টি ভুল অনুশীলন করুন`,
    }),
  },
  writing: {
    path: 'writing',
    text: () => ({
      en: 'Write one text and send it',
      bn: 'একটি লেখা লিখে পাঠান',
    }),
  },
  articles: {
    path: 'articles',
    text: () => ({
      en: 'One round of der · die · das',
      bn: 'der · die · das এক রাউন্ড',
    }),
  },
  dictation: {
    path: 'dictation',
    text: () => ({ en: 'One round of dictation', bn: 'শুনে লেখা এক রাউন্ড' }),
  },
};

const LESSON_NAMES: Record<PlanLessonKind, string> = {
  grammar: 'Grammar',
  reading: 'Reading',
  listening: 'Listening',
  speaking: 'Speaking',
};

/** Today's plan: a short list for the learner's level, time and exam date, ticked off by itself. */
@Component({
  selector: 'ds-plan-card',
  imports: [RouterLink, Icon],
  templateUrl: './plan-card.html',
  styleUrl: './plan-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // A tab left open overnight shows the new day when the learner comes back to it.
  host: { '(document:visibilitychange)': 'now.set(clock())' },
})
export class PlanCard {
  private readonly plan = inject(DailyPlan);
  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  private readonly auth = inject(AuthService);
  private readonly sync = inject(AccountSync);
  private readonly speech = inject(Speech);
  private readonly current = inject(CurrentLevel).code;

  protected readonly clock = () => Date.now();
  protected readonly now = signal(Date.now());
  protected readonly today = computed(() => dayKey(this.now()));

  protected readonly levels = LEVELS.filter((l) => l.hasVocabulary);
  protected readonly minuteOptions = PLAN_MINUTES;
  protected readonly editing = signal(false);
  protected readonly settings = this.plan.settings;
  protected readonly level = computed(() => findLevel(this.settings()?.level));

  /** What the form shows: the plan, or a good start for a new one. */
  protected readonly form = computed(() => {
    const level = this.levels.some((l) => l.code === this.current())
      ? this.current()
      : this.levels[0].code;
    return this.settings() ?? { level, minutes: 30, examDate: null };
  });

  private readonly grammar = this.lessonsOf('grammar', (l) => l.hasLessons);
  private readonly reading = this.lessonsOf(
    'reading',
    (l) => l.hasLessons || l.hasReading,
  );
  private readonly listening = this.lessonsOf('listening', (l) => l.hasLessons);
  private readonly speaking = this.lessonsOf('speaking', (l) => l.hasSpeaking);
  private readonly lists = [
    { kind: 'grammar', list: this.grammar },
    { kind: 'reading', list: this.reading },
    { kind: 'listening', list: this.listening },
    { kind: 'speaking', list: this.speaking },
  ] as const;

  protected readonly incomplete = computed(() =>
    this.lists.some(({ list }) => list.error()),
  );

  /** Everything the plan depends on, once it is known. */
  private readonly input = computed<PlanInput | null>(() => {
    const settings = this.settings();
    const level = this.level();
    if (!settings || !level) return null;
    // Another device may have made today's list or finished lessons already.
    if (!this.sync.ready()) return null;
    if (this.lists.some(({ list }) => list.isLoading())) return null;
    return {
      level: level.code,
      minutes: settings.minutes,
      day: dayNumber(this.today()),
      lessons: this.lists.flatMap(({ kind, list }) =>
        (list.hasValue() ? list.value() : []).map(({ slug, title }) => ({
          kind,
          slug,
          title,
          done: !!this.progress.get(lessonKey(kind, level.code, slug)),
        })),
      ),
      mistakes: this.mistakes.due(level.code, this.now()).length,
      writing: !!level.hasWriting && !!this.auth.user(),
      voice: this.speech.supported,
    };
  });

  protected readonly rows = computed(() => {
    const input = this.input();
    const items =
      this.plan.items(this.now()) ?? (input ? buildPlan(input) : null);
    return items?.map((item) => this.row(item)) ?? null;
  });
  protected readonly doneCount = computed(
    () => this.rows()?.filter((r) => r.done).length ?? 0,
  );
  protected readonly finished = computed(
    () => !!this.rows()?.length && this.doneCount() === this.rows()?.length,
  );

  /** Days to the exam; null without a date. */
  protected readonly days = computed(() => {
    const date = this.settings()?.examDate;
    return date ? daysUntil(date, this.now()) : null;
  });
  protected readonly pace = computed(() => {
    const input = this.input();
    const days = this.days();
    return input && !this.incomplete() && days !== null && days > 0
      ? pace(input, days)
      : null;
  });

  constructor() {
    // The day's list is kept as soon as it is complete, so that finished work stays on it.
    effect(() => {
      const input = this.input();
      if (!input || this.incomplete() || this.plan.items(this.now())) return;
      untracked(() => this.plan.fix(buildPlan(input), this.now()));
    });
  }

  protected save(event: Event): void {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const level = findLevel(String(data.get('level')));
    if (!level) return;
    this.now.set(Date.now());
    this.plan.configure({
      level: level.code,
      minutes: Number(data.get('minutes')),
      examDate: String(data.get('exam') ?? '') || null,
    });
    this.editing.set(false);
  }

  protected remove(): void {
    this.plan.configure(null);
    this.editing.set(false);
  }

  private row(item: PlanItem) {
    const level = this.settings()?.level ?? '';
    const count = Math.min(this.plan.done(item.key, this.now()), item.target);
    // Mistakes can also be removed by hand; then there may be fewer than planned.
    const none =
      item.kind === 'mistakes' && !this.mistakes.due(level, this.now()).length;
    const lesson = item.slug && item.title;
    const task = lesson
      ? null
      : TASKS[item.kind as Exclude<PlanKind, PlanLessonKind>];
    return {
      key: item.key,
      minutes: item.minutes,
      target: item.target,
      count,
      done: none || count >= item.target,
      label: lesson ? LESSON_NAMES[item.kind as PlanLessonKind] : null,
      text: item.title ?? task?.text(item.target),
      link: [
        '/levels',
        level,
        ...(lesson ? [item.kind, item.slug] : [task?.path]),
      ],
    };
  }

  private lessonsOf(
    kind: PlanLessonKind,
    has: (level: Level) => boolean | undefined,
  ) {
    return httpResource<LessonSummary[]>(() => {
      const level = this.level();
      return level && has(level) ? lessonsUrl(kind, level.code) : undefined;
    });
  }
}
