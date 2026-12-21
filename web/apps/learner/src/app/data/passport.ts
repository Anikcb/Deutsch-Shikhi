import {
  Injectable,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LessonProgress } from './lesson-progress';
import { LessonText } from './lessons';
import { ReviewStore } from './review-store';

const STORAGE_KEY = 'ds.passport.v1';

/** What the stamps measure, from this device's flashcards and lesson results. */
export interface PassportStats {
  /** Cards reviewed at least once. */
  reviewed: number;
  /** Cards with an interval of a day or more. */
  learned: number;
  grammar: number;
  listening: number;
  /** Grammar lessons with every exercise right. */
  perfectGrammar: number;
  /** der · die · das rounds with every noun right. */
  perfectArticles: number;
}

export interface StampDefinition {
  id: string;
  /** Airport code, as on a boarding pass. */
  code: string;
  city: string;
  title: LessonText;
  goal: LessonText;
  target: number;
  measure: (stats: PassportStats) => number;
}

/** Milestones on the way through Germany, in the order most learners reach them. */
export const STAMPS: readonly StampDefinition[] = [
  {
    id: 'frankfurt',
    code: 'FRA',
    city: 'Frankfurt',
    title: { en: 'Arrival', bn: 'আগমন' },
    goal: { en: 'Review your first flashcard', bn: 'প্রথম ফ্ল্যাশকার্ড রিভিউ করুন' },
    target: 1,
    measure: (s) => s.reviewed,
  },
  {
    id: 'hamburg',
    code: 'HAM',
    city: 'Hamburg',
    title: { en: 'First grammar lesson', bn: 'প্রথম ব্যাকরণ পাঠ' },
    goal: { en: 'Finish a grammar lesson', bn: 'একটি ব্যাকরণ পাঠ শেষ করুন' },
    target: 1,
    measure: (s) => s.grammar,
  },
  {
    id: 'leipzig',
    code: 'LEJ',
    city: 'Leipzig',
    title: { en: 'First recording', bn: 'প্রথম শোনা' },
    goal: { en: 'Finish a listening lesson', bn: 'একটি শোনার পাঠ শেষ করুন' },
    target: 1,
    measure: (s) => s.listening,
  },
  {
    id: 'koeln',
    code: 'CGN',
    city: 'Köln',
    title: { en: '25 words', bn: '২৫টি শব্দ' },
    goal: {
      en: 'Learn 25 words with flashcards',
      bn: 'ফ্ল্যাশকার্ডে ২৫টি শব্দ শিখুন',
    },
    target: 25,
    measure: (s) => s.learned,
  },
  {
    id: 'stuttgart',
    code: 'STR',
    city: 'Stuttgart',
    title: { en: 'Article ace', bn: 'আর্টিকেলের ওস্তাদ' },
    goal: {
      en: 'Get every noun right in a der · die · das round',
      bn: 'der · die · das-এর এক রাউন্ডে সব উত্তর সঠিক করুন',
    },
    target: 1,
    measure: (s) => s.perfectArticles,
  },
  {
    id: 'bremen',
    code: 'BRE',
    city: 'Bremen',
    title: { en: 'Perfect score', bn: 'পূর্ণ নম্বর' },
    goal: {
      en: 'Get every exercise right in a grammar lesson',
      bn: 'একটি ব্যাকরণ পাঠের সব অনুশীলন সঠিক করুন',
    },
    target: 1,
    measure: (s) => s.perfectGrammar,
  },
  {
    id: 'dresden',
    code: 'DRS',
    city: 'Dresden',
    title: { en: 'Grammar traveller', bn: 'ব্যাকরণের পথিক' },
    goal: { en: 'Finish 5 grammar lessons', bn: '৫টি ব্যাকরণ পাঠ শেষ করুন' },
    target: 5,
    measure: (s) => s.grammar,
  },
  {
    id: 'nuernberg',
    code: 'NUE',
    city: 'Nürnberg',
    title: { en: 'Good listener', bn: 'ভালো শ্রোতা' },
    goal: { en: 'Finish 5 listening lessons', bn: '৫টি শোনার পাঠ শেষ করুন' },
    target: 5,
    measure: (s) => s.listening,
  },
  {
    id: 'muenchen',
    code: 'MUC',
    city: 'München',
    title: { en: '100 words', bn: '১০০টি শব্দ' },
    goal: {
      en: 'Learn 100 words with flashcards',
      bn: 'ফ্ল্যাশকার্ডে ১০০টি শব্দ শিখুন',
    },
    target: 100,
    measure: (s) => s.learned,
  },
  {
    id: 'berlin',
    code: 'BER',
    city: 'Berlin',
    title: { en: 'The capital', bn: 'রাজধানী' },
    goal: {
      en: 'Learn 300 words with flashcards',
      bn: 'ফ্ল্যাশকার্ডে ৩০০টি শব্দ শিখুন',
    },
    target: 300,
    measure: (s) => s.learned,
  },
];

export interface Stamp extends StampDefinition {
  /** Progress towards the target, capped at the target. */
  value: number;
  earned: boolean;
  /** When the stamp was first seen as earned on this device (ISO date-time). */
  earnedAt?: string;
}

/**
 * The Reisepass: a stamp for each milestone, worked out from this device's progress. The date
 * a stamp was earned is kept on the device; `latest` holds a stamp earned during this visit, so
 * the app can celebrate it.
 */
@Injectable({ providedIn: 'root' })
export class Passport {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cards = inject(ReviewStore);
  private readonly lessons = inject(LessonProgress);
  private readonly earnedAt = signal<Record<string, string>>(this.read());

  /** A stamp earned during this visit, until it is dismissed. */
  readonly latest = signal<Stamp | null>(null);

  readonly stats = computed<PassportStats>(() => {
    const states = Object.values(this.cards.states());
    const results = Object.entries(this.lessons.results());
    const perfect = (kind: string) =>
      results.filter(
        ([key, r]) => key.startsWith(kind + ':') && r.best === r.total,
      ).length;
    return {
      // A word saved from a text has a card before its first review.
      reviewed: states.filter((s) => s.reps > 0).length,
      learned: states.filter((s) => s.interval >= 1).length,
      grammar: this.lessons.finished()['grammar'] ?? 0,
      listening: this.lessons.finished()['listening'] ?? 0,
      perfectGrammar: perfect('grammar'),
      perfectArticles: perfect('articles'),
    };
  });

  readonly stamps = computed<Stamp[]>(() => {
    const stats = this.stats();
    const dates = this.earnedAt();
    return STAMPS.map((definition) => {
      const value = Math.min(definition.measure(stats), definition.target);
      return {
        ...definition,
        value,
        earned: value >= definition.target,
        earnedAt: dates[definition.id],
      };
    });
  });

  readonly earnedCount = computed(
    () => this.stamps().filter((s) => s.earned).length,
  );

  /** The next stamp to work towards: the unearned one closest to done. */
  readonly next = computed(
    () =>
      this.stamps()
        .filter((s) => !s.earned)
        .sort((a, b) => b.value / b.target - a.value / a.target)[0],
  );

  constructor() {
    if (!this.browser) return;
    let firstRun = true;
    effect(() => {
      const stamps = this.stamps();
      untracked(() => {
        const dates = { ...this.earnedAt() };
        const fresh = stamps.filter((s) => s.earned && !dates[s.id]);
        if (!fresh.length) {
          firstRun = false;
          return;
        }
        const now = new Date().toISOString();
        for (const stamp of fresh) dates[stamp.id] = now;
        this.earnedAt.set(dates);
        this.write(dates);
        // Stamps already earned when the app opens are recorded quietly.
        if (!firstRun)
          this.latest.set({ ...fresh[fresh.length - 1], earnedAt: now });
        firstRun = false;
      });
    });
  }

  dismiss(): void {
    this.latest.set(null);
  }

  private read(): Record<string, string> {
    if (!this.browser) return {};
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<
        string,
        string
      >;
    } catch {
      return {};
    }
  }

  private write(dates: Record<string, string>): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dates));
    } catch {
      // Storage can be blocked; dates then last for this visit only.
    }
  }
}
