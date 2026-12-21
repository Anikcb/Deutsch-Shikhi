import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { LessonKind, LessonSummary, lessonsUrl } from '../../data/lessons';
import { findLevel } from '../../data/levels';
import { findSection } from '../../data/sections';
import { Icon } from '../../shared/icon';

/** A level's grammar, reading or listening lessons, its speaking tasks or its mock exams (/levels/A1/grammar), with what is already done. */
@Component({
  selector: 'ds-lesson-list',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as lv) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', lv.code]">{{ lv.code }}</a> /
        {{ section()?.title }}
      </nav>
      <div class="page-head">
        <div>
          <h1>{{ lv.code }} {{ section()?.title }}</h1>
          <p class="bn-display">
            {{ section()?.titleBn }}
            @if (lessons.hasValue() && lessons.value().length) {
              · {{ done() }} of {{ lessons.value().length }} done
            }
          </p>
        </div>
      </div>
      <p class="intro muted">{{ intro() }}</p>
      @if (kind() === 'listening' && lv.hasVocabulary) {
        <a
          class="btn btn-ghost practice"
          [routerLink]="['/levels', lv.code, 'dictation']"
          ><ds-icon name="pencil" [size]="18" />Dictation · শুনে লিখুন</a
        >
      }

      @if (lessons.isLoading()) {
        <p class="muted">Loading {{ lv.code }} lessons…</p>
      } @else if (lessons.error()) {
        <section class="card panel">
          <h2>Lessons could not be loaded</h2>
          <p class="muted">Check your connection and reload the page.</p>
        </section>
      } @else if (lessons.hasValue() && !lessons.value().length) {
        <section class="card panel empty">
          <span class="chip c-gold">Coming soon</span>
          <h2>
            {{ lv.code }} {{ section()?.title }}
            {{ kind() === 'tests' ? 'are' : 'is' }} being prepared
          </h2>
          <p class="muted">
            Every level gets its own content. Nothing from another level shows
            up here.
          </p>
          <a class="btn btn-accent" [routerLink]="['/levels', lv.code]"
            >Back to {{ lv.code }}</a
          >
        </section>
      } @else if (lessons.hasValue()) {
        <ol class="lessons">
          @for (lesson of lessons.value(); track lesson.slug; let i = $index) {
            <li>
              <a
                class="card lesson"
                [class.done]="result(lesson)"
                [routerLink]="['/levels', lv.code, kind(), lesson.slug]"
              >
                <span class="no" aria-hidden="true">{{ i + 1 }}</span>
                <span class="text">
                  <strong>{{ lesson.title.en }}</strong>
                  <span class="bn" lang="bn">{{ lesson.title.bn }}</span>
                  <span class="muted summary">{{ lesson.summary.en }}</span>
                </span>
                <span class="state">
                  @if (result(lesson); as r) {
                    <span class="chip c-green"
                      ><ds-icon name="check" [size]="14" />{{ r.best }}/{{
                        r.total
                      }}</span
                    >
                  } @else {
                    <span class="chip c-blue"
                      >{{ lesson.exercises }}
                      {{
                        kind() === 'grammar'
                          ? 'exercises'
                          : kind() === 'speaking'
                            ? 'cards'
                            : 'questions'
                      }}</span
                    >
                  }
                </span>
              </a>
            </li>
          }
        </ol>
      }
    } @else {
      <section class="card panel">
        <h1>Level not found</h1>
        <p class="muted">Choose one of the six levels from A1 to C2.</p>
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
    .practice {
      justify-self: start;
    }
    .empty {
      display: grid;
      gap: 10px;
      justify-items: start;
    }
    .lessons {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .lesson {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 16px;
      padding: 16px 18px;
      color: inherit;
      text-decoration: none;
      transition: transform 0.15s ease;
    }
    .lesson:hover {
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
    .lesson.done .no {
      background: var(--green);
      color: #fff;
    }
    .text {
      display: grid;
      gap: 2px;
    }
    .text strong {
      font-size: 17px;
    }
    .bn {
      font-family: var(--f-bn-text);
      color: var(--muted);
    }
    .summary {
      font-size: 14px;
    }
    @media (max-width: 560px) {
      .lesson {
        grid-template-columns: auto 1fr;
      }
      .state {
        grid-column: 2;
      }
    }
  `,
})
export class LessonListPage {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();
  /** Bound from route data: which lessons this page lists. */
  readonly kind = input<LessonKind>('grammar');

  private readonly progress = inject(LessonProgress);
  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly section = computed(() => findSection(this.kind()));
  protected readonly lessons = httpResource<LessonSummary[]>(() => {
    const level = this.level();
    return level ? lessonsUrl(this.kind(), level.code) : undefined;
  });

  protected readonly done = computed(() =>
    this.lessons.hasValue()
      ? this.lessons.value().filter((l) => this.result(l)).length
      : 0,
  );

  protected readonly intro = computed(
    () =>
      ({
        grammar:
          'One topic at a time: a short explanation in Bengali and English, examples, then exercises.',
        reading:
          'Everyday texts like the ones in the exam: emails, messages, notices and ads. Tap a word for its meaning, then answer the questions.',
        listening:
          'Listen to everyday German, then answer questions. Turn on the transcript only when you need it.',
        speaking:
          'Practise the three parts of the speaking exam: say your answer aloud, then compare it with a model answer. No teacher or partner needed.',
        tests:
          'Check how ready you are: Hören, Lesen, Schreiben and Sprechen against the clock, with explanations and model answers at the end.',
      })[this.kind()],
  );

  protected result(lesson: LessonSummary) {
    return this.progress.get(lessonKey(this.kind(), lesson.level, lesson.slug));
  }
}
