import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Article, articleRule } from '../../data/articles';
import { LevelSummary, levelsUrl } from '../../data/vocabulary';
import { Icon } from '../../shared/icon';
import { RouteLine } from '../../shared/route-line';
import { DepartureBoard } from './departure-board';

const TEASER: readonly { word: string; article: Article; bn: string }[] = [
  { word: 'Wohnung', article: 'die', bn: 'ফ্ল্যাট, বাসা' },
  { word: 'Brötchen', article: 'das', bn: 'ছোট রুটি, বান' },
  { word: 'Montag', article: 'der', bn: 'সোমবার' },
];

@Component({
  selector: 'ds-home',
  imports: [RouterLink, DecimalPipe, Icon, DepartureBoard, RouteLine],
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
