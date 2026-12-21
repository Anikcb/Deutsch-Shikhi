import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import {
  ExerciseAnswer,
  GrammarLesson,
  LessonSummary,
  lessonUrl,
  lessonsUrl,
} from '../../data/lessons';
import { findLevel } from '../../data/levels';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { ExerciseSet } from '../../shared/exercise-set';
import { Icon } from '../../shared/icon';
import { RichText } from '../../shared/rich-text';

/** One grammar lesson: explanation in Bengali and English, examples to hear, then exercises. */
@Component({
  selector: 'ds-grammar-lesson',
  imports: [RouterLink, Icon, RichText, ExerciseSet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as lv) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', lv.code]">{{ lv.code }}</a> /
        <a [routerLink]="['/levels', lv.code, 'grammar']">Grammar</a>
      </nav>

      @if (lesson.isLoading()) {
        <p class="muted">Loading the lesson…</p>
      } @else if (lesson.hasValue()) {
        @let l = lesson.value();
        <header class="page-head">
          <div>
            <span class="eyebrow"
              >{{ lv.code }} Grammar · Lesson {{ position() }}</span
            >
            <h1>{{ l.title.en }}</h1>
            <p class="bn-display">{{ l.title.bn }}</p>
          </div>
          @if (result(); as r) {
            <span class="chip c-green big"
              ><ds-icon name="check" [size]="16" />Best {{ r.best }}/{{
                r.total
              }}</span
            >
          }
        </header>
        <p class="summary">{{ l.summary.en }}</p>

        <article class="card panel body">
          @for (block of l.blocks; track $index) {
            @switch (block.type) {
              @case ('table') {
                <figure class="table">
                  @if (block.caption) {
                    <figcaption>
                      {{ block.caption.en }}
                      <span lang="bn">· {{ block.caption.bn }}</span>
                    </figcaption>
                  }
                  <div class="scroll">
                    <table>
                      <thead>
                        <tr>
                          @for (cell of block.head; track $index) {
                            <th scope="col">{{ cell }}</th>
                          }
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of block.rows; track $index) {
                          <tr>
                            @for (cell of row; track $index) {
                              <td>{{ cell }}</td>
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </figure>
              }
              @case ('examples') {
                <ul class="examples">
                  @for (ex of block.items; track $index) {
                    <li>
                      <p class="de" lang="de"><ds-rich [text]="ex.de" /></p>
                      @if (speech.supported) {
                        <button
                          type="button"
                          class="listen"
                          (click)="say(ex.de)"
                          [attr.aria-label]="'Listen: ' + plain(ex.de)"
                        >
                          <ds-icon name="volume" [size]="18" />
                        </button>
                      }
                      <p class="bn" lang="bn">{{ ex.bn }}</p>
                      <p class="en muted">{{ ex.en }}</p>
                    </li>
                  }
                </ul>
              }
              @case ('tip') {
                <aside class="tip">
                  <span class="tip-label">Tip · মনে রাখুন</span>
                  <p lang="bn"><ds-rich [text]="block.bn" /></p>
                  <p class="en"><ds-rich [text]="block.en" /></p>
                </aside>
              }
              @default {
                <div class="text">
                  <p lang="bn" class="bn-text"><ds-rich [text]="block.bn" /></p>
                  <p class="en"><ds-rich [text]="block.en" /></p>
                </div>
              }
            }
          }
          @if (l.needsReview?.includes('bn')) {
            <p class="review-note muted">
              The Bengali text is machine-assisted and waiting for review by a
              native speaker.
            </p>
          }
        </article>

        <section class="card panel practice" aria-labelledby="practice-title">
          <h2 id="practice-title">Practice · অনুশীলন</h2>
          <ds-exercise-set
            [exercises]="l.exercises"
            (answered)="note(l, $event)"
            (completed)="finish($event.score, $event.total)"
          />
        </section>

        <nav class="pager" aria-label="Lessons">
          @if (neighbour(-1); as prev) {
            <a
              class="btn btn-ghost"
              [routerLink]="['/levels', lv.code, 'grammar', prev.slug]"
              >← {{ prev.title.en }}</a
            >
          } @else {
            <span></span>
          }
          @if (neighbour(1); as nxt) {
            <a
              class="btn btn-brand"
              [routerLink]="['/levels', lv.code, 'grammar', nxt.slug]"
              >{{ nxt.title.en }} →</a
            >
          } @else {
            <a
              class="btn btn-brand"
              [routerLink]="['/levels', lv.code, 'grammar']"
              >All {{ lv.code }} grammar</a
            >
          }
        </nav>
      } @else {
        <section class="card panel">
          <h1>Lesson not found</h1>
          <p class="muted">This lesson is not part of {{ lv.code }} grammar.</p>
          <a
            class="btn btn-accent"
            [routerLink]="['/levels', lv.code, 'grammar']"
            >All {{ lv.code }} grammar</a
          >
        </section>
      }
    } @else {
      <section class="card panel">
        <h1>Level not found</h1>
        <a routerLink="/levels" class="btn btn-accent">See all levels</a>
      </section>
    }
  `,
  styles: `
    /* minmax(0, …): a wide table scrolls in its own box instead of widening the page. */
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 18px;
    }
    .big {
      padding: 6px 12px;
      font-size: 13px;
    }
    .summary {
      max-width: 44em;
      margin-top: -6px;
      font-size: 18px;
      color: var(--muted);
    }
    .body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
      padding: clamp(18px, 3vw, 30px);
    }
    .text {
      display: grid;
      gap: 6px;
      max-width: 46em;
    }
    .bn-text {
      font-family: var(--f-bn-text);
      font-size: 18px;
      line-height: 1.6;
    }
    .en {
      color: var(--muted);
    }
    .tip {
      display: grid;
      gap: 6px;
      max-width: 46em;
      padding: 14px 18px;
      border-radius: 12px;
      border-left: 4px solid var(--gold);
      background: var(--gold-soft);
    }
    .tip p[lang='bn'] {
      font-family: var(--f-bn-text);
      font-size: 17px;
    }
    .tip-label {
      font-family: var(--f-board);
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--gold);
    }
    .table {
      margin: 0;
    }
    figcaption {
      margin-bottom: 8px;
      font-weight: 700;
    }
    figcaption span {
      color: var(--muted);
      font-weight: 600;
    }
    .scroll {
      overflow-x: auto;
      border: 1px solid var(--line);
      border-radius: 12px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 16px;
    }
    th,
    td {
      padding: 10px 14px;
      text-align: left;
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }
    th {
      background: var(--board);
      color: var(--board-fg);
      font-family: var(--f-board);
      font-size: 15px;
      letter-spacing: 0.04em;
    }
    tbody tr:last-child td {
      border-bottom: 0;
    }
    td:first-child {
      font-weight: 700;
    }
    .examples {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .examples li {
      display: grid;
      grid-template-columns: 1fr auto;
      column-gap: 12px;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--surface-2);
    }
    .examples .de {
      font-size: 19px;
      font-weight: 600;
    }
    .examples .de,
    .examples .bn,
    .examples .en {
      grid-column: 1;
    }
    .examples .bn {
      font-family: var(--f-bn-text);
    }
    .listen {
      grid-column: 2;
      grid-row: 1 / span 3;
      align-self: center;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: var(--surface);
      color: var(--brand);
      cursor: pointer;
    }
    .review-note {
      font-size: 13px;
    }
    .practice {
      display: grid;
      gap: 12px;
      padding: clamp(18px, 3vw, 30px);
    }
    .pager {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }
  `,
})
export class GrammarLessonPage {
  /** Bound from the :code and :slug route parameters. */
  readonly code = input<string>();
  readonly slug = input<string>();

  protected readonly speech = inject(Speech);
  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  protected readonly level = computed(() => findLevel(this.code()));

  protected readonly lesson = httpResource<GrammarLesson>(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug ? lessonUrl('grammar', level.code, slug) : undefined;
  });
  private readonly list = httpResource<LessonSummary[]>(() => {
    const level = this.level();
    return level ? lessonsUrl('grammar', level.code) : undefined;
  });

  private readonly index = computed(() =>
    this.list.hasValue()
      ? this.list.value().findIndex((l) => l.slug === this.slug())
      : -1,
  );
  protected readonly position = computed(() =>
    this.index() >= 0 ? this.index() + 1 : '',
  );
  protected readonly result = computed(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug
      ? this.progress.get(lessonKey('grammar', level.code, slug))
      : undefined;
  });

  constructor() {
    // Leaving the page stops the voice.
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected neighbour(step: number): LessonSummary | undefined {
    const i = this.index();
    return i >= 0 && this.list.hasValue()
      ? this.list.value()[i + step]
      : undefined;
  }

  /** Wrong answers go into the mistake notebook. */
  protected note(lesson: GrammarLesson, answer: ExerciseAnswer): void {
    this.mistakes.note(answer, {
      source: 'grammar',
      level: lesson.level,
      slug: lesson.slug,
      title: lesson.title,
    });
  }

  protected finish(score: number, total: number): void {
    const level = this.level();
    const slug = this.slug();
    if (level && slug)
      this.progress.record(
        lessonKey('grammar', level.code, slug),
        score,
        total,
      );
  }

  protected say(text: string): void {
    this.speech.speak(this.plain(text));
  }

  protected plain(text: string): string {
    return text.split('**').join('');
  }
}
