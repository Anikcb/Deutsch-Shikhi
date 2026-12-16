import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { findLevel } from '../../data/levels';
import { TaskSummary, tasksUrl } from '../../data/schreiben';

/** A level's Schreiben tasks (/levels/A1/writing). */
@Component({
  selector: 'ds-writing-list',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as lv) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', lv.code]">{{ lv.code }}</a> / Writing
      </nav>
      <div class="page-head">
        <div>
          <h1>{{ lv.code }} Writing</h1>
          <p class="bn-display">লেখা · Schreiben</p>
        </div>
      </div>
      <p class="intro muted">
        Write a short message or email for each situation, then get feedback on
        every mistake with the grammar rule, in Bengali and English. The
        feedback comes from an AI model and can be wrong.
      </p>

      @if (tasks.isLoading()) {
        <p class="muted">Loading {{ lv.code }} writing tasks…</p>
      } @else if (tasks.error()) {
        <section class="card panel">
          <h2>Writing tasks could not be loaded</h2>
          <p class="muted">Check your connection and reload the page.</p>
        </section>
      } @else if (tasks.hasValue() && !tasks.value().length) {
        <section class="card panel empty">
          <span class="chip c-gold">Coming soon</span>
          <h2>{{ lv.code }} writing tasks are being prepared</h2>
          <a class="btn btn-accent" [routerLink]="['/levels', lv.code]">Back to {{ lv.code }}</a>
        </section>
      } @else if (tasks.hasValue()) {
        <ol class="tasks">
          @for (task of tasks.value(); track task.id; let i = $index) {
            <li>
              <a class="card task" [routerLink]="['/levels', lv.code, 'writing', task.id]">
                <span class="no" aria-hidden="true">{{ i + 1 }}</span>
                <span class="text">
                  <strong lang="de">{{ task.situation.de }}</strong>
                  <span class="muted">{{ task.situation.en }}</span>
                  <span class="bn" lang="bn">{{ task.situation.bn }}</span>
                </span>
                <span class="meta">
                  <span class="chip c-blue">{{ kindLabel(task) }}</span>
                  <span class="muted small">{{ task.words.min }}–{{ task.words.max }} words</span>
                </span>
              </a>
            </li>
          }
        </ol>
      }
    } @else {
      <section class="card panel">
        <h1>Level not found</h1>
        <a routerLink="/levels" class="btn btn-accent">See all levels</a>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .intro {
      max-width: 44em;
      margin-top: -6px;
    }
    .empty {
      display: grid;
      gap: 10px;
      justify-items: start;
    }
    .tasks {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .task {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 16px;
      padding: 16px 18px;
      color: inherit;
      text-decoration: none;
      transition: transform 0.15s ease;
    }
    .task:hover {
      transform: translateX(3px);
    }
    .no {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: var(--board);
      color: var(--board-fg);
      font-family: var(--f-board);
      font-size: 22px;
      font-weight: 700;
    }
    .text {
      display: grid;
      gap: 3px;
    }
    .bn {
      font-size: 0.95em;
    }
    .meta {
      display: grid;
      gap: 6px;
      justify-items: end;
      text-align: right;
    }
    .small {
      font-size: 0.85em;
    }
    @media (max-width: 640px) {
      .task {
        grid-template-columns: auto 1fr;
      }
      .meta {
        grid-column: 2;
        justify-items: start;
        text-align: left;
      }
    }
  `,
})
export class WritingListPage {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly tasks = httpResource<TaskSummary[]>(() => {
    const lv = this.level();
    return lv ? tasksUrl(lv.code) : undefined;
  });

  protected kindLabel(task: TaskSummary): string {
    const kind = task.kind === 'email' ? 'Email' : 'Message';
    return `${kind} · ${task.register === 'formal' ? 'Sie' : 'du'}`;
  }
}
