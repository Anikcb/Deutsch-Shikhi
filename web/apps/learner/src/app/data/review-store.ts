import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CardState, Grade, schedule } from './srs';

const STORAGE_KEY = 'ds.review.v1';

/**
 * Review progress in this browser. It works without an account; when the learner is signed in,
 * ProgressSync keeps it in step with the Learning service.
 */
@Injectable({ providedIn: 'root' })
export class ReviewStore {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly states = signal<Record<string, CardState>>(this.read());

  /** Schedules the card after a review and returns its new state. */
  grade(cardKey: string, grade: Grade, now = Date.now()): CardState {
    const next = schedule(this.states()[cardKey], grade, now);
    this.set(cardKey, next);
    return next;
  }

  set(cardKey: string, state: CardState): void {
    this.states.update((all) => ({ ...all, [cardKey]: state }));
    this.write(this.states());
  }

  /** Replaces all progress, e.g. with the merged account and device progress. */
  replace(states: Record<string, CardState>): void {
    this.states.set(states);
    this.write(states);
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

/** The parts of a card key; null for keys this version does not understand. */
export function parseCardKey(
  key: string,
): { level: string; partOfSpeech: string; word: string } | null {
  const [level, partOfSpeech, ...rest] = key.split(':');
  const word = rest.join(':');
  return level && partOfSpeech && word ? { level, partOfSpeech, word } : null;
}
