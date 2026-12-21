import { HttpClient } from '@angular/common/http';
import {
  Injectable,
  PLATFORM_ID,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { DailyPlan } from './daily-plan';
import { LessonProgress } from './lesson-progress';
import { Mistakes } from './mistakes';
import { ReviewStore, cardKey, isNewer, parseCardKey } from './review-store';
import { CardState, Grade } from './srs';
import { VocabularyEntry } from './vocabulary';

export const LEARNING_URL = '/api/learning';

/** A card as the Learning service stores it. */
export interface CardDto {
  level: string;
  word: string;
  partOfSpeech: string;
  vocabularyId: string | null;
  state: CardState;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline';

/**
 * Keeps review progress in step with the learner's account. Scheduling stays in the browser,
 * so reviews work offline; each review is sent to the Learning service, and on sign-in the
 * account's progress and this device's are merged (more reviews wins) and uploaded.
 */
@Injectable({ providedIn: 'root' })
export class ProgressSync {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly store = inject(ReviewStore);
  private readonly mistakes = inject(Mistakes);
  private readonly plan = inject(DailyPlan);
  private readonly lessons = inject(LessonProgress);
  private syncedUser: string | null = null;

  /** "local" while signed out: progress lives on this device only. */
  readonly status = signal<SyncStatus>('local');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect(() => {
      const user = this.auth.user();
      const status = this.auth.status();
      untracked(() => {
        if (!user) {
          this.syncedUser = null;
          this.status.set('local');
          // Only once the server has said so: while it is unreachable the learner keeps their cards.
          if (status === 'signed-out') this.useOwner(null);
        } else if (this.syncedUser !== user.id) {
          this.syncedUser = user.id;
          this.useOwner(user.id);
          void this.sync();
        }
      });
    });
  }

  /** Cards, lesson results, mistakes and the plan on this device belong to one learner at a time. */
  private useOwner(owner: string | null): void {
    this.store.use(owner);
    this.mistakes.use(owner);
    this.plan.use(owner);
    this.lessons.use(owner);
  }

  /** Merges the account's progress with this device's and uploads what the account lacks. */
  async sync(): Promise<void> {
    const user = this.syncedUser;
    this.status.set('syncing');
    try {
      const remote = await firstValueFrom(
        this.http.get<CardDto[]>(`${LEARNING_URL}/progress`),
      );
      if (this.syncedUser !== user) return;
      const merged: Record<string, CardState> = {};
      for (const card of remote) merged[cardKey(card)] = card.state;

      const upload = [];
      for (const [key, state] of Object.entries(this.store.states())) {
        const account = merged[key];
        const parts = parseCardKey(key);
        if (!parts || (account && !isNewer(state, account))) continue;
        merged[key] = state;
        upload.push({ ...parts, vocabularyId: null, state });
      }

      this.store.replace(merged);
      if (upload.length) {
        await firstValueFrom(
          this.http.post(`${LEARNING_URL}/progress/import`, { cards: upload }),
        );
      }
      if (this.syncedUser === user) this.status.set('synced');
    } catch {
      if (this.syncedUser !== user) return;
      // Progress stays on this device; the next sign-in or page load tries again.
      this.status.set('offline');
    }
  }

  /** Sends a card saved for later to the account. If it fails, the next sync uploads it. */
  save(entry: VocabularyEntry, state: CardState): void {
    const user = this.auth.user()?.id;
    if (!user) return;
    const { level, word, partOfSpeech } = entry;
    const card = {
      level,
      word,
      partOfSpeech,
      vocabularyId: entry.id ?? null,
      state,
    };
    const done = (status: SyncStatus) => {
      if (this.auth.user()?.id === user) this.status.set(status);
    };
    this.http
      .post(`${LEARNING_URL}/progress/import`, { cards: [card] })
      .subscribe({
        next: () => done('synced'),
        error: () => done('offline'),
      });
  }

  /** Sends one review to the account. If it fails, the next sync uploads it. */
  record(entry: VocabularyEntry, grade: Grade, state: CardState): void {
    const user = this.auth.user()?.id;
    if (!user) return;
    const sameLearner = () => this.auth.user()?.id === user;
    this.http
      .post<CardDto>(`${LEARNING_URL}/reviews`, {
        level: entry.level,
        word: entry.word,
        partOfSpeech: entry.partOfSpeech,
        vocabularyId: entry.id ?? null,
        grade,
        state,
      })
      .subscribe({
        next: (card) => {
          if (!sameLearner()) return;
          // Another device was further along: take the account's state.
          if (isNewer(card.state, state)) this.store.set(cardKey(card), card.state);
          this.status.set('synced');
        },
        error: () => {
          if (sameLearner()) this.status.set('offline');
        },
      });
  }
}
