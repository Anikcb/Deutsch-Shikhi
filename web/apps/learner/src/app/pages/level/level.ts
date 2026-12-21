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

  /** Every section lives inside the level: /levels/A1/grammar holds A1 grammar only. */
  protected sectionLink(section: Section): unknown[] {
    return ['/levels', this.level()?.code, section.id];
  }

  protected isAvailable(section: Section): boolean {
    const level = this.level();
    if (section.id === 'vocabulary') return !!level?.hasVocabulary;
    if (section.id === 'reading')
      return !!(level?.hasLessons || level?.hasReading);
    if (section.id === 'speaking') return !!level?.hasSpeaking;
    if (section.id === 'tests') return !!level?.hasTests;
    if (section.id === 'writing') return !!level?.hasWriting;
    if (section.id === 'grammar' || section.id === 'listening')
      return !!level?.hasLessons;
    return false;
  }

  private neighbour(step: number) {
    const current = this.level();
    if (!current) return undefined;
    return LEVELS[LEVELS.indexOf(current) + step];
  }
}
