import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LEVELS, findLevel } from '../../data/levels';
import { SECTIONS, Section } from '../../data/sections';
import { Icon } from '../../shared/icon';
import { RouteLine } from '../../shared/route-line';

@Component({
  selector: 'ds-level',
  imports: [RouterLink, Icon, RouteLine],
  templateUrl: './level.html',
  styleUrl: './level.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelPage {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly sections = SECTIONS;

  protected readonly previous = computed(() => this.neighbour(-1));
  protected readonly next = computed(() => this.neighbour(1));

  /** Vocabulary opens the level's word list; other sections their overview page. */
  protected sectionLink(section: Section): unknown[] {
    const level = this.level();
    return section.id === 'vocabulary' && level
      ? ['/levels', level.code, 'vocabulary']
      : ['/', section.id];
  }

  protected isAvailable(section: Section): boolean {
    return section.id === 'vocabulary' && !!this.level()?.hasVocabulary;
  }

  private neighbour(step: number) {
    const current = this.level();
    if (!current) return undefined;
    return LEVELS[LEVELS.indexOf(current) + step];
  }
}
