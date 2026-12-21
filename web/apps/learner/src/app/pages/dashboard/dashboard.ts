import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { CurrentLevel } from '../../data/current-level';
import { Mistakes } from '../../data/mistakes';
import { LEARNING_URL, ProgressSync } from '../../data/progress-sync';
import { Icon } from '../../shared/icon';
import { PlanCard } from './plan-card';

/** Response of GET /api/learning/dashboard. */
export interface DashboardData {
  cardsStudied: number;
  dueNow: number;
  dueToday: number;
  learned: number;
  reviewsToday: number;
  streakDays: number;
  lastSevenDays: { date: string; reviews: number }[];
  levels: { level: string; studied: number; learned: number }[];
}

interface LevelSummary {
  code: string;
  entries: number;
}

const WEEKDAY = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

/** The signed-in learner's progress: words due, streak, this week's reviews and each level. */
@Component({
  selector: 'ds-dashboard',
  imports: [RouterLink, Icon, PlanCard],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage {
  private readonly sync = inject(ProgressSync);
  private readonly auth = inject(AuthService);
  protected readonly user = this.auth.user;
  protected readonly authStatus = this.auth.status;
  /** Buttons open the level the learner was last in. */
  protected readonly level = inject(CurrentLevel).code;
  private readonly mistakes = inject(Mistakes);
  /** Kept on this device, so it also shows without an account. */
  protected readonly mistakesDue = computed(
    () => this.mistakes.due(this.level()).length,
  );

  /** Days are counted in the learner's own time zone. */
  protected readonly data = httpResource<DashboardData>(() =>
    this.user()
      ? `${LEARNING_URL}/dashboard?utcOffsetMinutes=${-new Date().getTimezoneOffset()}`
      : undefined,
  );
  protected readonly levels = httpResource<LevelSummary[]>(
    () => '/api/content/levels',
  );

  protected readonly firstName = computed(
    () => this.user()?.displayName.split(' ')[0] ?? '',
  );

  protected readonly greeting = computed(() => {
    const hour = new Date().getHours();
    return hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
  });

  /** The last seven days as bars; heights relative to the busiest day. */
  protected readonly week = computed(() => {
    const days = this.data.value()?.lastSevenDays ?? [];
    const busiest = Math.max(1, ...days.map((d) => d.reviews));
    return days.map((day, index) => ({
      label: WEEKDAY.format(new Date(`${day.date}T12:00:00`)).replace('.', ''),
      reviews: day.reviews,
      height: Math.round((day.reviews / busiest) * 100),
      today: index === days.length - 1,
    }));
  });

  protected readonly weekSummary = computed(() =>
    this.week()
      .map((d) => `${d.label}: ${d.reviews}`)
      .join(', '),
  );

  /** Every level with vocabulary, with how much of it the learner has studied. */
  protected readonly levelRows = computed(() => {
    const progress = this.data.value()?.levels ?? [];
    const levels = this.levels.hasValue() ? this.levels.value() : [];
    return levels.map((level) => {
      const mine = progress.find((p) => p.level === level.code);
      const studied = mine?.studied ?? 0;
      return {
        code: level.code,
        total: level.entries,
        studied,
        learned: mine?.learned ?? 0,
        percent: level.entries
          ? Math.round((studied / level.entries) * 100)
          : 0,
      };
    });
  });

  constructor() {
    // Device progress may be uploaded right after sign-in; show the merged numbers.
    effect(() => {
      if (this.sync.status() === 'synced' && this.user()) {
        untracked(() => this.data.reload());
      }
    });
  }
}
