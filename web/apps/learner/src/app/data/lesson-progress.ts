import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DailyPlan } from './daily-plan';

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

/**
 * Finished lessons and best scores on this device. Like flashcard progress before sign-in,
 * it works without an account; it feeds the lesson lists and the Reisepass stamps.
 */
@Injectable({ providedIn: 'root' })
export class LessonProgress {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly plan = inject(DailyPlan);
  readonly results = signal<Record<string, LessonResult>>(this.read());

  /** Finished lessons per kind, e.g. { grammar: 3, listening: 1 }. */
  readonly finished = computed(() => {
    const counts: Record<string, number> = {};
    for (const key of Object.keys(this.results())) {
      const kind = key.split(':')[0];
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return counts;
  });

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

  private read(): Record<string, LessonResult> {
    if (!this.browser) return {};
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<
        string,
        LessonResult
      >;
    } catch {
      return {};
    }
  }

  private write(): void {
    if (!this.browser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.results()));
    } catch {
      // Storage can be full or blocked; results then last for this visit only.
    }
  }
}
