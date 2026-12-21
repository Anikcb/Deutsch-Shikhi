import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Article, articleRule } from '../../data/articles';
import { LevelSummary, levelsUrl } from '../../data/vocabulary';
import { Speech, VoiceKind } from '../../data/speech';
import { DepartureBoard } from './departure-board';

const TEASER: readonly { word: string; article: Article; bn: string }[] = [
  { word: 'Wohnung', article: 'die', bn: 'ফ্ল্যাট, বাসা' },
  { word: 'Brötchen', article: 'das', bn: 'ছোট রুটি, বান' },
  { word: 'Montag', article: 'der', bn: 'সোমবার' },
];

/** First line of the A1 listening scene "Am Bahnhof". */
const SCENE = {
  de: 'Entschuldigung, wann fährt der nächste Zug nach Köln?',
  bn: 'মাফ করবেন, কোলনের পরের ট্রেন কখন ছাড়বে?',
};

/** Opening lines of the A1 listening scene "Im Café". */
const CAFE: readonly {
  speaker: string;
  voice: VoiceKind;
  de: string;
  bn: string;
}[] = [
  {
    speaker: 'Kellnerin',
    voice: 'female',
    de: 'Guten Tag! Was möchten Sie trinken?',
    bn: 'শুভ দিন! আপনি কী পান করবেন?',
  },
  {
    speaker: 'Rafi',
    voice: 'male',
    de: 'Ich hätte gern einen Tee mit Milch, bitte.',
    bn: 'আমাকে এক কাপ দুধ চা দিন, প্লিজ।',
  },
  {
    speaker: 'Kellnerin',
    voice: 'female',
    de: 'Gern. Möchten Sie auch etwas essen?',
    bn: 'অবশ্যই। কিছু খাবেনও কি?',
  },
  {
    speaker: 'Rafi',
    voice: 'male',
    de: 'Ja. Haben Sie Kuchen?',
    bn: 'হ্যাঁ। আপনাদের কেক আছে?',
  },
];

/** The eight parts of every level, as listed on the home page. */
const PARTS = [
  {
    name: 'Vocabulary',
    bn: 'শব্দভান্ডার',
    text: 'Words by topic with article, plural, Bengali meaning, audio and verb tables.',
    link: '/levels/A1/vocabulary',
    live: true,
  },
  {
    name: 'Grammar',
    bn: 'ব্যাকরণ',
    text: 'One topic at a time, explained in Bengali first, with tables, examples and practice.',
    link: '/levels/A1/grammar',
    live: true,
  },
  {
    name: 'Reading',
    bn: 'পড়া',
    text: 'Emails, messages, notices and short stories, each with its new words and exam-style questions.',
    link: '/levels/A1/reading',
    live: true,
  },
  {
    name: 'Listening',
    bn: 'শোনা',
    text: 'Everyday dialogues with transcripts, Bengali meanings and questions.',
    link: '/levels/A1/listening',
    live: true,
  },
  {
    name: 'Writing',
    bn: 'লেখা',
    text: 'Schreiben tasks in the exam format, with AI feedback on every mistake in Bengali and English.',
    link: '/levels/A1/writing',
    live: true,
  },
  {
    name: 'Speaking',
    bn: 'বলা',
    text: 'Answer exam-style cards aloud, record yourself and compare with a model answer.',
    link: '/levels/A1/speaking',
    live: true,
  },
  {
    name: 'Tutorials',
    bn: 'টিউটোরিয়াল',
    text: 'Short video lessons from real situations, with notes, transcript and a quiz.',
    link: '/levels/A1/tutorials',
    live: false,
  },
  {
    name: 'Mock exams',
    bn: 'মক পরীক্ষা',
    text: 'All four parts of the exam against the clock, with explanations and model answers.',
    link: '/levels/A1/tests',
    live: true,
  },
] as const;

/** Bar heights for the decorative waveform next to the play button. */
const BARS = Array.from({ length: 64 }, (_, i) =>
  Math.round(
    10 + Math.abs(Math.sin(i * 0.7) * 0.6 + Math.sin(i * 0.23) * 0.4) * 42,
  ),
);

@Component({
  selector: 'ds-home',
  imports: [RouterLink, DecimalPipe, DepartureBoard],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  /**
   * Live word counts from the Content service. The home page is prerendered at build
   * time, so they load in the browser only; until then (or offline) no number is shown.
   */
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly levels = httpResource<LevelSummary[]>(() =>
    this.browser ? levelsUrl : undefined,
  );

  /** Total words across all levels, or undefined while loading or offline. */
  protected readonly wordCount = computed(() => {
    if (this.levels.error()) return undefined;
    const total = this.levels.value()?.reduce((sum, l) => sum + l.entries, 0);
    return total || undefined;
  });

  /** Levels that have words, e.g. "A1 + A2". */
  protected readonly liveLevels = computed(() => {
    const codes = this.levels.error() ? [] : (this.levels.value() ?? []);
    return codes.length ? codes.map((l) => l.code).join(' + ') : 'A1 + A2';
  });

  protected readonly speech = inject(Speech);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected readonly scene = SCENE;
  protected readonly cafe = CAFE;
  protected readonly parts = PARTS;
  protected readonly bars = BARS;

  /** Which recording the page started, so each button shows its own state. */
  private readonly playing = signal<'scene' | 'cafe' | null>(null);
  protected readonly cafePlaying = computed(
    () => this.speech.speaking() && this.playing() === 'cafe',
  );

  protected toggleScene(): void {
    if (this.speech.speaking()) {
      this.speech.stop();
      return;
    }
    this.playing.set('scene');
    this.speech.speak(SCENE.de, 'female', 0.9);
  }

  protected toggleCafe(): void {
    if (this.cafePlaying()) {
      this.speech.stop();
      return;
    }
    this.playing.set('cafe');
    this.speech.speakAll(
      CAFE.map((l) => ({ text: l.de, voice: l.voice })),
      0.9,
    );
  }

  protected readonly articles: readonly Article[] = ['der', 'die', 'das'];

  protected readonly teaserIndex = signal(0);
  protected readonly picked = signal<Article | null>(null);
  protected readonly noun = computed(() => TEASER[this.teaserIndex()]);
  protected readonly rule = computed(() =>
    articleRule(this.noun().word, this.noun().article),
  );
  protected readonly teaserCount = TEASER.length;

  protected pick(article: Article): void {
    if (!this.picked()) this.picked.set(article);
  }

  protected next(): void {
    this.teaserIndex.update((i) => (i + 1) % TEASER.length);
    this.picked.set(null);
  }

  protected buttonClass(article: Article): string {
    const picked = this.picked();
    if (!picked) return article;
    if (article === this.noun().article) return article + ' is-right';
    return article === picked ? article + ' is-wrong' : article;
  }
}
