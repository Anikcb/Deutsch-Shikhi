import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CardState, Grade, schedule } from './srs';

const STORAGE_KEY = 'ds.review.v1';

/** Review progress kept in this browser until accounts and the Learning service exist. */
@Injectable({ providedIn: 'root' })
export class ReviewStore {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly states = signal<Record<string, CardState>>(this.read());

  grade(cardKey: string, grade: Grade, now = Date.now()): void {
    this.states.update((all) => ({
      ...all,
      [cardKey]: schedule(all[cardKey], grade, now),
    }));
    this.write(this.states());
  }

  private read(): Record<string, CardState> {
    if (!this.browser) return {};
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<
        string,
        CardState
      >;
    } catch {
      return {};
    }
  }

  private write(states: Record<string, CardState>): void {
    if (!this.browser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(states));
    } catch {
      // Storage can be full or blocked; progress then lasts for this visit only.
    }
  }
}

/** Stable key for a vocabulary entry across sessions. */
export const cardKey = (entry: {
  level: string;
  word: string;
  partOfSpeech: string;
}) => `${entry.level}:${entry.partOfSpeech}:${entry.word}`;
