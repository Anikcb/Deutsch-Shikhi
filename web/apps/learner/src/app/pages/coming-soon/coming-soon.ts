import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { findLevel } from '../../data/levels';

/** A level's section that arrives in a later milestone, e.g. /levels/A1/grammar. */
@Component({
  selector: 'ds-coming-soon',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as level) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', level.code]">{{ level.code }}</a> /
        {{ section() }}
      </nav>
      <section class="card soon">
        <span class="eyebrow">Gate opens soon</span>
        <h1>{{ level.code }} {{ section() }}</h1>
        @if (sectionBn()) {
          <p class="bn-display bn">{{ level.code }} {{ sectionBn() }}</p>
        }
        <p class="muted">{{ message() }}</p>
        <p class="muted" lang="bn">এই অংশটি শিগগিরই আসছে।</p>
        <div class="actions">
          @if (level.hasVocabulary) {
            <a
              [routerLink]="['/levels', level.code, 'flashcards']"
              class="btn btn-accent"
              >Review {{ level.code }} words meanwhile</a
            >
            <a
              [routerLink]="['/levels', level.code, 'vocabulary']"
              class="btn btn-ghost"
              >{{ level.code }} vocabulary</a
            >
          } @else {
            <a [routerLink]="['/levels', level.code]" class="btn btn-accent"
              >Back to {{ level.code }}</a
            >
          }
        </div>
      </section>
    } @else {
      <section class="card soon">
        <h1>Level not found</h1>
        <p class="muted">Choose one of the six levels from A1 to C2.</p>
        <a routerLink="/levels" class="btn btn-accent">See all levels</a>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .soon {
      display: grid;
      gap: 10px;
      justify-items: start;
      max-width: 640px;
      padding: 36px;
    }
    h1 {
      font-size: clamp(30px, 4vw, 42px);
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .bn {
      color: var(--muted);
      font-size: 22px;
      font-weight: 700;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 8px;
    }
  `,
})
export class ComingSoon {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();
  /** Bound from route data. */
  readonly section = input('Coming soon');
  readonly sectionBn = input('');
  readonly message = input('This section is being built.');

  protected readonly level = computed(() => findLevel(this.code()));
}
