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
import { ReviewStore, cardKey, parseCardKey } from './review-store';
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

/** The state with more reviews wins; with equal reviews, the one due later (the newer schedule). */
export function isNewer(a: CardState, b: CardState): boolean {
  return a.reps > b.reps || (a.reps === b.reps && a.due > b.due);
}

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
  private syncedUser: string | null = null;

  /** "local" while signed out: progress lives on this device only. */
  readonly status = signal<SyncStatus>('local');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect(() => {
      const user = this.auth.user();
      untracked(() => {
        if (!user) {
          this.syncedUser = null;
          this.status.set('local');
        } else if (this.syncedUser !== user.id) {
          this.syncedUser = user.id;
          void this.sync();
        }
      });
    });
  }

  /** Merges the account's progress with this device's and uploads what the account lacks. */
  async sync(): Promise<void> {
    this.status.set('syncing');
    try {
      const remote = await firstValueFrom(
        this.http.get<CardDto[]>(`${LEARNING_URL}/progress`),
      );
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
      this.status.set('synced');
    } catch {
      // Progress stays on this device; the next sign-in or page load tries again.
      this.status.set('offline');
    }
  }

  /** Sends one review to the account. If it fails, the next sync uploads it. */
  record(entry: VocabularyEntry, grade: Grade, state: CardState): void {
    if (!this.auth.user()) return;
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
          // Another device was further along: take the account's state.
          if (isNewer(card.state, state)) this.store.set(cardKey(card), card.state);
          this.status.set('synced');
        },
        error: () => this.status.set('offline'),
      });
  }
}
