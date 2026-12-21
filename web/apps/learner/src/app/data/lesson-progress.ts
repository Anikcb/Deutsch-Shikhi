import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { SyncedStore } from './account-sync';
import { DailyPlan } from './daily-plan';
import { ReviewStore } from './review-store';

/** Results without an account; an account's are kept under `<key>:<user id>`. */
const STORAGE_KEY = 'ds.lessons.v1';

/** The best result of one exercise set: a grammar lesson, a listening lesson, or a der/die/das or dictation round. */
export interface LessonResult {
  best: number;
  total: number;
  /** When the set was first finished (ISO date-time). */
  completedAt: string;
}

/** Key of a result, e.g. "grammar:A1:modal-verbs" or "articles:A2". */
export const lessonKey = (kind: string, level: string, slug?: string) =>
  slug ? `${kind}:${level}:${slug}` : `${kind}:${level}`;

type Results = Record<string, LessonResult>;

/** Both devices' results: the best score with its total, and the first completion. */
function mergeResults(a: Results, b: Results): Results {
  const merged = { ...a };
  for (const [key, theirs] of Object.entries(b)) {
    const mine = merged[key];
    if (!mine) {
      merged[key] = theirs;
      continue;
    }
    const best =
      mine.best > theirs.best ||
      (mine.best === theirs.best && mine.total <= theirs.total)
        ? mine
        : theirs;
    const completedAt =
      mine.completedAt < theirs.completedAt
        ? mine.completedAt
        : theirs.completedAt;
    merged[key] = { best: best.best, total: best.total, completedAt };
  }
  return merged;
}

/**
 * Finished lessons and best scores. They work without an account; an account has its own here,
 * and AccountSync brings them to the learner's other devices. They feed the lesson lists, the
 * daily plan and the Reisepass stamps.
 */
@Injectable({ providedIn: 'root' })
export class LessonProgress implements SyncedStore {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly plan = inject(DailyPlan);
  private owner = inject(ReviewStore).currentOwner;
  readonly results = signal<Results>(this.read());

  /** Finished lessons per kind, e.g. { grammar: 3, listening: 1 }. */
  readonly finished = computed(() => {
    const counts: Record<string, number> = {};
    for (const key of Object.keys(this.results())) {
      const kind = key.split(':')[0];
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return counts;
  });

  constructor() {
    // Results used to be kept without a name, also for a signed-in learner: they get them now.
    if (this.owner !== null) this.adopt(this.read(STORAGE_KEY));
  }

  /** Switches to an account's results; those from before signing in move to the account. */
  use(owner: string | null): void {
    if (owner === this.owner) return;
    const guest = this.owner === null ? this.results() : {};
    this.owner = owner;
    this.results.set(this.read());
    if (owner !== null) this.adopt(guest);
  }

  synced(): Results {
    return this.results();
  }

  merge(items: Record<string, object>): void {
    this.results.update((all) => mergeResults(all, items as Results));
    this.write();
  }

  get(key: string): LessonResult | undefined {
    return this.results()[key];
  }

  /** Records a finished set; keeps the best score and the first completion date. */
  record(
    key: string,
    score: number,
    total: number,
    now = new Date(),
  ): LessonResult {
    const previous = this.results()[key];
    const result: LessonResult = {
      best: Math.max(score, previous?.best ?? 0),
      total,
      completedAt: previous?.completedAt ?? now.toISOString(),
    };
    this.results.update((all) => ({ ...all, [key]: result }));
    this.write();
    this.plan.count(key, now.getTime());
    return result;
  }

  /** Moves results without a name to the account; the next learner must not get them too. */
  private adopt(guest: Results): void {
    if (!Object.keys(guest).length) return;
    this.merge(guest);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing was stored then.
    }
  }

  private key(): string {
    return this.owner === null ? STORAGE_KEY : `${STORAGE_KEY}:${this.owner}`;
  }

  private read(key = this.key()): Results {
    if (!this.browser) return {};
    try {
      return JSON.parse(localStorage.getItem(key) ?? '{}') as Results;
    } catch {
      return {};
    }
  }

  private write(): void {
    if (!this.browser) return;
    try {
      localStorage.setItem(this.key(), JSON.stringify(this.results()));
    } catch {
      // Storage can be full or blocked; results then last for this visit only.
    }
  }
}
