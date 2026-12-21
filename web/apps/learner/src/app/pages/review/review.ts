import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DailyPlan } from '../../data/daily-plan';
import { ReviewStore, cardKey } from '../../data/review-store';
import { ProgressSync } from '../../data/progress-sync';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { findLevel } from '../../data/levels';
import { DAY, Grade, buildSession, nextLabel } from '../../data/srs';
import {
  VocabularyEntry,
  spokenForm,
  vocabularyUrl,
} from '../../data/vocabulary';
import { Icon } from '../../shared/icon';

const GRADES: readonly { id: Grade; label: string; key: string }[] = [
  { id: 'again', label: 'Again', key: '1' },
  { id: 'hard', label: 'Hard', key: '2' },
  { id: 'good', label: 'Good', key: '3' },
  { id: 'easy', label: 'Easy', key: '4' },
];

/**
 * Flashcards for one level's words (/levels/A1/flashcards), with spaced repetition.
 * Progress syncs to the account when signed in.
 */
@Component({
  selector: 'ds-review',
  imports: [RouterLink, Icon],
  templateUrl: './review.html',
  styleUrl: './review.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
})
export class Review {
  private readonly store = inject(ReviewStore);
  private readonly sync = inject(ProgressSync);
  private readonly plan = inject(DailyPlan);
  protected readonly signedIn = inject(AuthService).user;

  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly words = httpResource<VocabularyEntry[]>(() => {
    const level = this.level();
    return level?.hasVocabulary ? vocabularyUrl(level.code) : undefined;
  });

  /** The cards of this session; a new level (same page, other :code) starts over. */
  protected readonly session = linkedSignal<unknown, VocabularyEntry[] | null>({
    source: this.level,
    computation: () => null,
  });
  protected readonly index = signal(0);
  protected readonly flipped = signal(false);
  protected readonly counts = signal<Record<Grade, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });

  protected readonly grades = GRADES;
  protected readonly card = computed(() => this.session()?.[this.index()]);
  protected readonly finished = computed(() => {
    const s = this.session();
    // An empty session is not a finished one: there was nothing to review.
    return !!s?.length && this.index() >= s.length;
  });
  protected readonly progress = computed(() => {
    const s = this.session();
    return s?.length
      ? Math.round((Math.min(this.index(), s.length) / s.length) * 100)
      : 0;
  });

  /** Cards of this level due right now, and cards already learned. */
  protected readonly stats = computed(() => {
    const now = Date.now();
    const states = this.store.states();
    const prefix = this.level()?.code + ':';
    let due = 0;
    let learned = 0;
    let tomorrow = 0;
    for (const [key, state] of Object.entries(states)) {
      if (!key.startsWith(prefix)) continue;
      if (state.due <= now) due++;
      if (state.due <= now + DAY) tomorrow++;
      if (state.interval >= 1) learned++;
    }
    return { due, learned, tomorrow };
  });

  constructor() {
    // Start a session as soon as the level's words arrive.
    effect(() => {
      if (this.session() === null && this.words.hasValue()) this.startSession();
    });
  }

  protected startSession(): void {
    const words = this.words.hasValue() ? this.words.value() : [];
    this.session.set(
      buildSession(words, cardKey, this.store.states(), Date.now()),
    );
    this.index.set(0);
    this.flipped.set(false);
    this.counts.set({ again: 0, hard: 0, good: 0, easy: 0 });
  }

  protected flip(): void {
    if (this.card()) this.flipped.update((f) => !f);
  }

  protected rate(grade: Grade): void {
    const card = this.card();
    if (!card || !this.flipped()) return;
    const state = this.store.grade(cardKey(card), grade);
    this.sync.record(card, grade, state);
    this.plan.count(`cards:${card.level}`);
    this.counts.update((c) => ({ ...c, [grade]: c[grade] + 1 }));
    this.flipped.set(false);
    this.index.update((i) => i + 1);
  }

  protected label(grade: Grade): string {
    const card = this.card();
    return card
      ? nextLabel(this.store.states()[cardKey(card)], grade, Date.now())
      : '';
  }

  protected speak(entry: VocabularyEntry, event: Event): void {
    event.stopPropagation();
    if (typeof speechSynthesis === 'undefined') return;
    const utterance = new SpeechSynthesisUtterance(spokenForm(entry));
    utterance.lang = 'de-DE';
    utterance.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }

  protected onKey(event: KeyboardEvent): void {
    // Cmd+3 or Ctrl+3 switches browser tabs; it is not a grade.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (event.key === ' ' && this.card()) {
      event.preventDefault();
      this.flip();
      return;
    }
    const grade = GRADES.find((g) => g.key === event.key);
    if (grade && this.flipped()) this.rate(grade.id);
  }
}
