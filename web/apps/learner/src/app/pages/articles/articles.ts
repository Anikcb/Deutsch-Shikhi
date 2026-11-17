import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Article, articleRule } from '../../data/articles';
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
  const pool = [...nouns];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/** der / die / das drill on real nouns, with the gender rule explained in Bengali. */
@Component({
  selector: 'ds-articles',
  imports: [RouterLink],
  templateUrl: './articles.html',
  styleUrl: './articles.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Articles {
  protected readonly level = signal<'A1' | 'A2'>('A1');
  protected readonly words = httpResource<VocabularyEntry[]>(() =>
    vocabularyUrl(this.level()),
  );

  protected readonly deck = signal<VocabularyEntry[] | null>(null);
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

  protected setLevel(level: 'A1' | 'A2'): void {
    if (level === this.level()) return;
    this.level.set(level);
    this.deck.set(null);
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
  }

  protected next(): void {
    this.index.update((i) => i + 1);
    this.picked.set(null);
  }

  protected buttonClass(article: Article): string {
    const picked = this.picked();
    if (!picked) return article;
    if (article === this.noun()?.article) return article + ' is-right';
    return article === picked ? article + ' is-wrong' : article;
  }
}
