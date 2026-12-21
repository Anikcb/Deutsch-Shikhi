import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CardState, Grade, schedule } from './srs';

/** Cards reviewed without an account; an account's cards are kept under `<key>:<user id>`. */
const STORAGE_KEY = 'ds.review.v1';
/** Whose cards are in use, so a page reload shows them before the session is restored. */
const OWNER_KEY = 'ds.review.owner.v1';

/** The state with more reviews wins; with equal reviews, the one due later (the newer schedule). */
export function isNewer(a: CardState, b: CardState): boolean {
  return a.reps > b.reps || (a.reps === b.reps && a.due > b.due);
}

/**
 * Review progress in this browser. It works without an account; when the learner is signed in,
 * ProgressSync keeps it in step with the Learning service. Every account has its own cards here,
 * so learners who share a device never see or upload each other's.
 */
@Injectable({ providedIn: 'root' })
export class ReviewStore {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private owner: string | null = this.storedOwner();
  readonly states = signal<Record<string, CardState>>(this.read());

  /** Whose cards are in use: a user id, or null without an account. */
  get currentOwner(): string | null {
    return this.owner;
  }

  /**
   * Switches to an account's cards, or with null to those reviewed without an account. Cards
   * reviewed before signing in move to the account.
   */
  use(owner: string | null): void {
    if (owner === this.owner) return;
    const guest = this.owner === null ? this.states() : {};
    this.owner = owner;
    const states = this.read();
    if (owner !== null) {
      for (const [key, state] of Object.entries(guest)) {
        if (!states[key] || isNewer(state, states[key])) states[key] = state;
      }
    }
    this.replace(states);
    this.writeOwner(owner);
  }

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

  private key(): string {
    return this.owner === null ? STORAGE_KEY : `${STORAGE_KEY}:${this.owner}`;
  }

  private storedOwner(): string | null {
    if (!this.browser) return null;
    try {
      return localStorage.getItem(OWNER_KEY);
    } catch {
      return null;
    }
  }

  private writeOwner(owner: string | null): void {
    if (!this.browser) return;
    try {
      if (owner === null) {
        localStorage.removeItem(OWNER_KEY);
      } else {
        localStorage.setItem(OWNER_KEY, owner);
        // The account has these cards now; the next learner must not get them too.
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Storage can be blocked; nothing is kept after this visit then.
    }
  }

  private read(): Record<string, CardState> {
    if (!this.browser) return {};
    try {
      return JSON.parse(localStorage.getItem(this.key()) ?? '{}') as Record<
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
      localStorage.setItem(this.key(), JSON.stringify(states));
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
