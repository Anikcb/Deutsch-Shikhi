import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LessonText } from './lessons';
import { LevelCode } from './levels';
import { ReviewStore } from './review-store';
import { DAY } from './srs';

/** A plan made without an account; an account's is kept under `<key>:<user id>`. */
const STORAGE_KEY = 'ds.plan.v1';

/** Minutes a day the learner can choose from. */
export const PLAN_MINUTES = [20, 30, 45, 60];

export interface PlanSettings {
  level: LevelCode;
  minutes: number;
  /** "2027-02-01", or null for learners without an exam in sight. */
  examDate: string | null;
}

export type PlanLessonKind = 'grammar' | 'reading' | 'listening' | 'speaking';
export type PlanKind =
  PlanLessonKind | 'cards' | 'mistakes' | 'writing' | 'articles' | 'dictation';

export interface PlanLesson {
  kind: PlanLessonKind;
  slug: string;
  title: LessonText;
  done: boolean;
}

/** One line of the plan; it is done once `key` has been counted `target` times today. */
export interface PlanItem {
  kind: PlanKind;
  key: string;
  target: number;
  minutes: number;
  /** For a lesson: which one. */
  slug?: string;
  title?: LessonText;
}

export interface PlanInput {
  level: string;
  minutes: number;
  /** Any day number; it only decides which days have a writing task. */
  day: number;
  /** The level's lessons in learning order. */
  lessons: readonly PlanLesson[];
  /** Mistakes waiting in the notebook. */
  mistakes: number;
  /** True when the learner can get feedback on writing (it needs an account). */
  writing: boolean;
  /** True when the browser can read German aloud. */
  voice: boolean;
}

/** About how long one lesson takes; also the order in which equally advanced sections come. */
const LESSON_MINUTES: Record<PlanLessonKind, number> = {
  grammar: 10,
  reading: 8,
  listening: 8,
  speaking: 10,
};
const WRITING_MINUTES = 15;
/** Ten cards or ten mistakes. */
const TEN_MINUTES = 5;
const MOST_CARDS = 30;

/** Warm up with what is known, then learn something new, then play. */
const ORDER: PlanKind[] = [
  'cards',
  'mistakes',
  'grammar',
  'reading',
  'listening',
  'speaking',
  'writing',
  'articles',
  'dictation',
];

/** What to do on one day, never longer than the learner's time. */
export function buildPlan(input: PlanInput): PlanItem[] {
  const { level } = input;
  const items: PlanItem[] = [];
  let left = input.minutes;
  const add = (item: PlanItem | undefined): boolean => {
    if (!item || item.minutes > left) return false;
    items.push(item);
    left -= item.minutes;
    return true;
  };

  const planned = new Set<PlanLesson>();
  const addLesson = () => {
    const lesson = nextLesson(input.lessons, planned);
    if (lesson) planned.add(lesson);
    return add(lesson && lessonItem(lesson, level));
  };

  // The day's main task comes first, so there is always time for it.
  const writes = input.writing && (input.minutes >= 45 || input.day % 3 === 0);
  if (writes)
    add({
      kind: 'writing',
      key: `writing:${level}`,
      target: 1,
      minutes: WRITING_MINUTES,
    });
  else addLesson();

  if (input.mistakes)
    add({
      kind: 'mistakes',
      key: `mistakes:${level}`,
      target: Math.min(10, input.mistakes),
      minutes: TEN_MINUTES,
    });
  const cards: PlanItem = {
    kind: 'cards',
    key: `cards:${level}`,
    target: 10,
    minutes: TEN_MINUTES,
  };
  const hasCards = add(cards);

  addLesson();
  add({ kind: 'articles', key: `articles:${level}`, target: 1, minutes: 3 });
  if (input.voice)
    add({
      kind: 'dictation',
      key: `dictation:${level}`,
      target: 1,
      minutes: 5,
    });
  while (addLesson());
  while (hasCards && left >= TEN_MINUTES && cards.target < MOST_CARDS) {
    cards.target += 10;
    cards.minutes += TEN_MINUTES;
    left -= TEN_MINUTES;
  }

  return items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** The next open lesson of the section with the smallest share finished. */
function nextLesson(
  lessons: readonly PlanLesson[],
  planned: ReadonlySet<PlanLesson>,
): PlanLesson | undefined {
  const finished = (l: PlanLesson) => l.done || planned.has(l);
  let best: { lesson: PlanLesson; share: number } | undefined;
  for (const kind of Object.keys(LESSON_MINUTES)) {
    const section = lessons.filter((l) => l.kind === kind);
    const lesson = section.find((l) => !finished(l));
    if (!lesson) continue;
    const share = section.filter(finished).length / section.length;
    if (!best || share < best.share) best = { lesson, share };
  }
  return best?.lesson;
}

const lessonItem = (lesson: PlanLesson, level: string): PlanItem => ({
  kind: lesson.kind,
  key: `${lesson.kind}:${level}:${lesson.slug}`,
  target: 1,
  minutes: LESSON_MINUTES[lesson.kind],
  slug: lesson.slug,
  title: lesson.title,
});

export interface Pace {
  /** Lessons of the level that are not finished. */
  left: number;
  /** True when they fit in before the exam. */
  fits: boolean;
  /** Otherwise the shortest daily time with which they would, if there is one. */
  enough?: number;
}

/** Whether the level's lessons can be finished in the days before the exam. */
export function pace(input: PlanInput, days: number): Pace {
  const left = input.lessons.filter((l) => !l.done).length;
  const fits = (minutes: number) => {
    // Writing days have fewer lessons, so look at three days together.
    const inThreeDays = [0, 1, 2]
      .flatMap((day) => buildPlan({ ...input, minutes, day }))
      .filter((i) => i.slug).length;
    return left <= Math.ceil((inThreeDays / 3) * days);
  };
  if (fits(input.minutes)) return { left, fits: true };
  const enough = PLAN_MINUTES.find((m) => m > input.minutes && fits(m));
  return enough ? { left, fits: false, enough } : { left, fits: false };
}

/** The learner's calendar day, e.g. "2026-12-21". */
export function dayKey(now = Date.now()): string {
  const d = new Date(now);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Counts calendar days; UTC only so that every day has 24 hours. */
export const dayNumber = (day: string): number => Date.parse(day) / DAY;

/** Days from today to a date: 0 today, negative once it has passed. */
export const daysUntil = (date: string, now = Date.now()): number =>
  dayNumber(date) - dayNumber(dayKey(now));

interface Stored {
  settings: PlanSettings | null;
  /** The day that `counts` and `items` belong to. */
  day: string;
  counts: Record<string, number>;
  items: PlanItem[] | null;
}

const EMPTY: Stored = { settings: null, day: '', counts: {}, items: null };

/**
 * The daily plan: what the learner chose, today's list, and what was done today. The list is
 * fixed for the day, so a finished lesson is ticked off instead of making room for the next one.
 * Work is counted without a plan too, so one made in the evening knows about the morning.
 * It lives on this device, separately for each account.
 */
@Injectable({ providedIn: 'root' })
export class DailyPlan {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private owner = inject(ReviewStore).currentOwner;
  private readonly state = signal<Stored>(this.read());

  readonly settings = computed(() => this.state().settings);

  /** Switches to an account's plan; one made before signing in moves to an account without. */
  use(owner: string | null): void {
    if (owner === this.owner) return;
    const guest = this.owner === null ? this.state() : EMPTY;
    this.owner = owner;
    const mine = this.read();
    if (owner === null) {
      this.state.set(mine);
      return;
    }
    const today = this.today(mine);
    const counts = { ...today.counts };
    for (const [key, n] of Object.entries(this.today(guest).counts))
      counts[key] = (counts[key] ?? 0) + n;
    const { settings, items } = mine.settings ? today : this.today(guest);
    this.save({ ...today, settings, items, counts });
    this.clearGuest();
  }

  /** Saves the learner's choices; null removes the plan. */
  configure(settings: PlanSettings | null): void {
    const { settings: old, items } = this.state();
    const same =
      old?.level === settings?.level && old?.minutes === settings?.minutes;
    this.save({ ...this.state(), settings, items: same ? items : null });
  }

  /** Today's list, or null when it has not been made yet. */
  items(now = Date.now()): PlanItem[] | null {
    const state = this.state();
    return state.day === dayKey(now) ? state.items : null;
  }

  /** Keeps this list for the rest of the day. */
  fix(items: PlanItem[], now = Date.now()): void {
    this.save({ ...this.today(this.state(), now), items });
  }

  /** Something was done, e.g. "cards:A1" or "grammar:A1:plural". */
  count(key: string, now = Date.now()): void {
    const today = this.today(this.state(), now);
    const n = (today.counts[key] ?? 0) + 1;
    this.save({ ...today, counts: { ...today.counts, [key]: n } });
  }

  /** How often it was done today. */
  done(key: string, now = Date.now()): number {
    const state = this.state();
    return state.day === dayKey(now) ? (state.counts[key] ?? 0) : 0;
  }

  /** The state without what belongs to an earlier day. */
  private today(state: Stored, now = Date.now()): Stored {
    const day = dayKey(now);
    return state.day === day
      ? state
      : { settings: state.settings, day, counts: {}, items: null };
  }

  private key(): string {
    return this.owner === null ? STORAGE_KEY : `${STORAGE_KEY}:${this.owner}`;
  }

  private read(): Stored {
    if (!this.browser) return EMPTY;
    try {
      const stored = JSON.parse(
        localStorage.getItem(this.key()) ?? '{}',
      ) as Partial<Stored>;
      return { ...EMPTY, ...stored };
    } catch {
      return EMPTY;
    }
  }

  private save(state: Stored): void {
    this.state.set(state);
    if (!this.browser) return;
    try {
      localStorage.setItem(this.key(), JSON.stringify(state));
    } catch {
      // Storage can be full or blocked; the plan then lasts for this visit only.
    }
  }

  /** The account has this plan now; the next learner must not get it too. */
  private clearGuest(): void {
    if (!this.browser) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing was stored then.
    }
  }
}
