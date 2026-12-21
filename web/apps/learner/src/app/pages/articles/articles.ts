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
import { Article, articleRule } from '../../data/articles';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { findLevel } from '../../data/levels';
import { Mistakes } from '../../data/mistakes';
import { shuffle } from '../../data/shuffle';
import { VocabularyEntry, vocabularyUrl } from '../../data/vocabulary';

const ROUND = 10;

/** Picks `count` random nouns that have a single article. */
export function pickNouns(
  words: readonly VocabularyEntry[],
  count = ROUND,
  random = Math.random,
): VocabularyEntry[] {
  const nouns = words.filter(
    (w) => w.partOfSpeech === 'noun' && w.article && !w.pluralOnly,
  );
  return shuffle(nouns, random).slice(0, count);
}

/** der / die / das drill on one level's nouns, with the gender rule explained in Bengali. */
@Component({
  selector: 'ds-articles',
  imports: [RouterLink],
  templateUrl: './articles.html',
  styleUrl: './articles.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Articles {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly words = httpResource<VocabularyEntry[]>(() => {
    const level = this.level();
    return level?.hasVocabulary ? vocabularyUrl(level.code) : undefined;
  });

  /** This round's nouns; a new level (same page, other :code) starts over. */
  protected readonly deck = linkedSignal<unknown, VocabularyEntry[] | null>({
    source: this.level,
    computation: () => null,
  });
  protected readonly index = signal(0);
  protected readonly picked = signal<Article | null>(null);
  protected readonly score = signal(0);
  protected readonly options: readonly Article[] = ['der', 'die', 'das'];

  protected readonly noun = computed(() => this.deck()?.[this.index()]);
  protected readonly finished = computed(() => {
    const d = this.deck();
    return !!d && this.index() >= d.length;
  });
  protected readonly rule = computed(() => {
    const n = this.noun();
    return n?.article ? articleRule(n.word, n.article) : null;
  });

  constructor() {
    effect(() => {
      if (this.deck() === null && this.words.hasValue()) this.restart();
    });
  }

  protected restart(): void {
    this.deck.set(pickNouns(this.words.hasValue() ? this.words.value() : []));
    this.index.set(0);
    this.picked.set(null);
    this.score.set(0);
  }

  protected pick(article: Article): void {
    const noun = this.noun();
    if (!noun || this.picked()) return;
    this.picked.set(article);
    if (article === noun.article) this.score.update((s) => s + 1);
    else this.note(noun, article);
  }

  /** A wrong article goes into the mistake notebook as a question of its own. */
  private note(noun: VocabularyEntry, picked: Article): void {
    if (!noun.article) return;
    const rule = articleRule(noun.word, noun.article);
    const { bn, en } = noun.meanings;
    this.mistakes.add({
      source: 'articles',
      level: noun.level,
      task: {
        type: 'choice',
        prompt: `___ ${noun.word}`,
        options: [...this.options],
        answer: this.options.indexOf(noun.article),
        explain: {
          en: en ? `${noun.word}: ${en}. ${rule.en}` : rule.en,
          bn: `${noun.word}: ${bn}। ${rule.bn}`,
        },
      },
      yours: picked,
    });
  }

  protected next(): void {
    this.index.update((i) => i + 1);
    this.picked.set(null);
    // The best round per level counts towards the Reisepass.
    const deck = this.deck();
    const level = this.level();
    if (this.finished() && deck?.length && level) {
      this.progress.record(
        lessonKey('articles', level.code),
        this.score(),
        deck.length,
      );
    }
  }

  protected buttonClass(article: Article): string {
    const picked = this.picked();
    if (!picked) return article;
    if (article === this.noun()?.article) return article + ' is-right';
    return article === picked ? article + ' is-wrong' : article;
  }
}
