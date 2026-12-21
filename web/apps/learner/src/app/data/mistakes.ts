import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DailyPlan } from './daily-plan';
import { DictationTask } from './dictation';
import { Exercise, ExerciseAnswer, LessonText } from './lessons';
import { ReviewStore } from './review-store';
import { VoiceKind } from './speech';

/** Mistakes made without an account; an account's are kept under `<key>:<user id>`. */
const STORAGE_KEY = 'ds.mistakes.v1';

/** Enough for months of learning, and small enough to leave room for everything else. */
export const MAX_MISTAKES = 300;

/** Days until a mistake is asked again after the first, second, … right answer. */
const STEPS = [1, 3];
/** Right answers in a row, on different days, after which a mistake leaves the notebook. */
export const RIGHT_NEEDED = STEPS.length + 1;

export type MistakeSource =
  'grammar' | 'reading' | 'listening' | 'articles' | 'dictation' | 'tests';

/** The text or recording a question is about; without it the question makes no sense. */
export interface Material {
  kind: 'text' | 'recording';
  lines: { de: string; label?: string; voice?: VoiceKind }[];
}

/** Where a mistake was made. */
export interface MistakeOrigin {
  source: MistakeSource;
  level: string;
  /** The lesson, for a link back to it. */
  slug?: string;
  title?: LessonText;
  material?: Material;
}

export interface NewMistake extends MistakeOrigin {
  task: Exercise | DictationTask;
  /** The wrong answer; empty when the learner asked for the solution. */
  yours: string;
}

export interface Mistake extends NewMistake {
  id: string;
  /** How often it was answered wrong. */
  times: number;
  /** Right answers since the last wrong one. */
  right: number;
  /** When it is asked again (ms since epoch). */
  due: number;
  /** When it was last answered wrong (ms since epoch). */
  at: number;
}

/** The same question gets the same id wherever it comes up again. */
function mistakeId({ source, level, slug, task }: NewMistake): string {
  const question =
    task.type === 'dictation'
      ? [task.text]
      : [
          task.prompt,
          ...(task.type === 'choice'
            ? [...task.options, task.answer]
            : task.answers),
        ];
  return [source, level, slug ?? '', ...question].join('|');
}

/** Midnight, `days` days from now, in the learner's time zone. */
function dayFrom(now: number, days: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

/**
 * The mistake notebook: wrong answers from every section, asked again until they are right on
 * three different days. The whole question is kept, so practice works offline and does not
 * depend on the lesson. It lives on this device, separately for each account.
 */
@Injectable({ providedIn: 'root' })
export class Mistakes {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly plan = inject(DailyPlan);
  /** Whose notebook is open: a user id, or null without an account. */
  readonly owner = signal(inject(ReviewStore).currentOwner);
  private readonly all = signal<Mistake[]>(this.read());

  /** Switches to an account's mistakes; those made before signing in move to the account. */
  use(owner: string | null): void {
    if (owner === this.owner()) return;
    const guest = this.owner() === null ? this.all() : [];
    this.owner.set(owner);
    const mine = this.read();
    if (owner === null) {
      this.all.set(mine);
      return;
    }
    const known = new Set(mine.map((m) => m.id));
    this.save([...mine, ...guest.filter((m) => !known.has(m.id))]);
    this.clearGuest();
  }

  /** A level's mistakes, the latest first. */
  ofLevel(level: string): Mistake[] {
    return this.all()
      .filter((m) => m.level === level)
      .sort((a, b) => b.at - a.at);
  }

  /** A level's mistakes to practise now, the longest waiting first. */
  due(level: string, now = Date.now()): Mistake[] {
    return this.all()
      .filter((m) => m.level === level && m.due <= now)
      .sort((a, b) => a.due - b.due);
  }

  add(mistake: NewMistake, now = Date.now()): void {
    const id = mistakeId(mistake);
    const known = this.all().find((m) => m.id === id);
    const others = this.all().filter((m) => m.id !== id);
    this.save([
      ...others,
      {
        ...mistake,
        id,
        times: (known?.times ?? 0) + 1,
        right: 0,
        due: now,
        at: now,
      },
    ]);
  }

  /** Takes an answer from a lesson; only a wrong one goes into the notebook. */
  note(answer: ExerciseAnswer, origin: MistakeOrigin): void {
    if (!answer.right)
      this.add({ ...origin, task: answer.exercise, yours: answer.yours });
  }

  /** Records an answer given in the notebook; "fixed" means it has left the notebook. */
  answer(
    id: string,
    right: boolean,
    yours: string,
    now = Date.now(),
  ): 'kept' | 'fixed' {
    const mistake = this.all().find((m) => m.id === id);
    if (!mistake) return 'fixed';
    this.plan.count(`mistakes:${mistake.level}`, now);
    if (!right) {
      this.add({ ...mistake, yours }, now);
      return 'kept';
    }
    const count = mistake.right + 1;
    if (count >= RIGHT_NEEDED) {
      this.remove(id);
      return 'fixed';
    }
    const due = dayFrom(now, STEPS[count - 1]);
    this.save(
      this.all().map((m) => (m.id === id ? { ...m, right: count, due } : m)),
    );
    return 'kept';
  }

  remove(id: string): void {
    this.save(this.all().filter((m) => m.id !== id));
  }

  private key(): string {
    const owner = this.owner();
    return owner === null ? STORAGE_KEY : `${STORAGE_KEY}:${owner}`;
  }

  private read(): Mistake[] {
    if (!this.browser) return [];
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem(this.key()) ?? '[]',
      );
      return Array.isArray(stored) ? (stored as Mistake[]) : [];
    } catch {
      return [];
    }
  }

  private save(mistakes: Mistake[]): void {
    const kept =
      mistakes.length > MAX_MISTAKES
        ? [...mistakes].sort((a, b) => b.at - a.at).slice(0, MAX_MISTAKES)
        : mistakes;
    this.all.set(kept);
    if (!this.browser) return;
    try {
      localStorage.setItem(this.key(), JSON.stringify(kept));
    } catch {
      // Storage can be full or blocked; the notebook then lasts for this visit only.
    }
  }

  /** The account has these mistakes now; the next learner must not get them too. */
  private clearGuest(): void {
    if (!this.browser) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing was stored then.
    }
  }
}
