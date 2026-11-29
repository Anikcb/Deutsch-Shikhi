import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrentLevel } from '../../data/current-level';
import { LEVELS } from '../../data/levels';
import { RouteLine } from '../../shared/route-line';

/** All six levels. Each one is its own space; this is where the learner picks one. */
@Component({
  selector: 'ds-levels',
  imports: [RouterLink, RouteLine],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-head">
      <div>
        <h1>All levels</h1>
        <p class="bn-display">সব লেভেল · A1 থেকে C2</p>
      </div>
    </div>
    <p class="intro muted">
      Every level has its own vocabulary, flashcards, grammar, reading, listening,
      tutorials and mock exams. Pick the level you are studying for.
    </p>

    <section class="card panel line-card">
      <ds-route-line [current]="current()" />
    </section>

    <ul class="levels">
      @for (level of levels; track level.code) {
        <li>
          <a
            class="card panel level"
            [class.current]="level.code === current()"
            [routerLink]="['/levels', level.code]"
          >
            <span class="code">{{ level.code }}</span>
            <span class="names">
              <strong>{{ level.de }}</strong>
              <span class="muted">{{ level.name }} · {{ level.stage }}</span>
              <span class="bn-display bn">{{ level.nameBn }}</span>
            </span>
            <span class="summary muted">{{ level.summary }}</span>
            <span class="tags">
              @if (level.code === current()) {
                <span class="chip c-blue">You are here</span>
              }
              @if (level.hasVocabulary) {
                <span class="chip c-green">Vocabulary ready</span>
              } @else {
                <span class="chip c-gold">Coming next</span>
              }
            </span>
          </a>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
    }
    .intro {
      max-width: 44em;
      margin-top: -8px;
      font-size: 17px;
    }
    .line-card {
      padding: 28px 22px;
    }
    .levels {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    @media (max-width: 1100px) {
      .levels {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 640px) {
      .levels {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .level {
      display: grid;
      gap: 10px;
      height: 100%;
      color: inherit;
      text-decoration: none;
      transition: transform 0.2s ease;
    }
    .level:hover {
      transform: translateY(-3px);
    }
    .level.current {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    .code {
      font-family: var(--f-board);
      font-size: 44px;
      font-weight: 700;
      line-height: 1;
    }
    .names {
      display: grid;
      gap: 2px;
    }
    .names strong {
      font-size: 19px;
    }
    .bn {
      font-weight: 700;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-self: end;
    }
  `,
})
export class LevelsPage {
  protected readonly levels = LEVELS;
  protected readonly current = inject(CurrentLevel).code;
}
