import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Article, articleRule } from '../../data/articles';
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
  imports: [RouterLink, Icon, DepartureBoard, RouteLine],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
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
