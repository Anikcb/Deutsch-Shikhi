import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import {
  ExerciseAnswer,
  LessonSummary,
  ListeningLesson,
  lessonUrl,
  lessonsUrl,
} from '../../data/lessons';
import { findLevel } from '../../data/levels';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { ExerciseSet } from '../../shared/exercise-set';
import { Icon } from '../../shared/icon';

const NORMAL = 0.95;
const SLOW = 0.72;

/**
 * One Hören lesson. The dialogue is read aloud by the browser's German voices, one voice per
 * speaker; the transcript stays hidden until the learner asks for it, then the questions.
 */
@Component({
  selector: 'ds-listening-lesson',
  imports: [RouterLink, Icon, ExerciseSet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as lv) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', lv.code]">{{ lv.code }}</a> /
        <a [routerLink]="['/levels', lv.code, 'listening']">Listening</a>
      </nav>

      @if (lesson.isLoading()) {
        <p class="muted">Loading the recording…</p>
      } @else if (lesson.hasValue()) {
        @let l = lesson.value();
        <header class="page-head">
          <div>
            <span class="eyebrow"
              >{{ lv.code }} Hören · Recording {{ position() }}</span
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

        <section class="situation">
          <span class="label">Situation · পরিস্থিতি</span>
          <p>{{ l.situation.en }}</p>
          <p lang="bn">{{ l.situation.bn }}</p>
        </section>

        <section class="card player" aria-labelledby="player-title">
          <h2 id="player-title" class="sr-only">Player</h2>
          @if (speech.supported) {
            <div class="controls">
              @if (speech.speaking()) {
                <button
                  type="button"
                  class="btn btn-board btn-lg"
                  (click)="speech.stop()"
                >
                  <span class="stop" aria-hidden="true"></span> Stop
                </button>
              } @else {
                <button
                  type="button"
                  class="btn btn-board btn-lg"
                  (click)="play(l)"
                >
                  <ds-icon name="play" [size]="20" />
                  {{ plays() ? 'Play again' : 'Play' }} · শুনুন
                </button>
              }
              <label class="slow">
                <input
                  type="checkbox"
                  [checked]="slow()"
                  (change)="slow.set(!slow())"
                />
                Slower · ধীরে
              </label>
            </div>
            <ul class="speakers" aria-label="Speakers">
              @for (s of l.speakers; track s.id) {
                <li [class.talking]="speakerNow() === s.id">
                  <span class="dot" aria-hidden="true"></span>{{ s.name }}
                </li>
              }
            </ul>
            <p class="hint">
              Listen once or twice before you open the transcript. · ট্রান্সক্রিপ্ট
              খোলার আগে এক-দুবার শুনুন।
            </p>
          } @else {
            <p class="hint">
              This browser cannot read German aloud. Read the transcript
              instead, or open the page in Chrome, Edge or Safari.
            </p>
          }
          <div class="toggles">
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              [attr.aria-expanded]="showTranscript()"
              (click)="showTranscript.set(!showTranscript())"
            >
              {{ showTranscript() ? 'Hide' : 'Show' }} transcript
            </button>
            @if (showTranscript()) {
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                [attr.aria-pressed]="showTranslation()"
                (click)="showTranslation.set(!showTranslation())"
              >
                {{ showTranslation() ? 'Hide' : 'Show' }} translation · অনুবাদ
              </button>
            }
          </div>
          @if (showTranscript()) {
            <ol class="transcript">
              @for (line of l.lines; track $index) {
                <li [class.now]="speech.current() === $index">
                  <span class="who">{{ name(l, line.speaker) }}</span>
                  <div>
                    <p class="de" lang="de">{{ line.de }}</p>
                    @if (showTranslation()) {
                      <p class="bn" lang="bn">{{ line.bn }}</p>
                      <p class="en muted">{{ line.en }}</p>
                    }
                  </div>
                  @if (speech.supported) {
                    <button
                      type="button"
                      class="listen"
                      [attr.aria-label]="'Play this line: ' + line.de"
                      (click)="playLine(l, $index)"
                    >
                      <ds-icon name="volume" [size]="16" />
                    </button>
                  }
                </li>
              }
            </ol>
          }
        </section>

        <section class="card panel questions" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions · প্রশ্ন</h2>
          <ds-exercise-set
            label="Question"
            [exercises]="l.questions"
            (answered)="note(l, $event)"
            (completed)="finish($event.score, $event.total)"
          />
        </section>

        <nav class="pager" aria-label="Recordings">
          @if (neighbour(-1); as prev) {
            <a
              class="btn btn-ghost"
              [routerLink]="['/levels', lv.code, 'listening', prev.slug]"
              >← {{ prev.title.en }}</a
            >
          } @else {
            <span></span>
          }
          @if (neighbour(1); as nxt) {
            <a
              class="btn btn-brand"
              [routerLink]="['/levels', lv.code, 'listening', nxt.slug]"
              >{{ nxt.title.en }} →</a
            >
          } @else {
            <a
              class="btn btn-brand"
              [routerLink]="['/levels', lv.code, 'listening']"
              >All {{ lv.code }} listening</a
            >
          }
        </nav>
      } @else {
        <section class="card panel">
          <h1>Recording not found</h1>
          <a
            class="btn btn-accent"
            [routerLink]="['/levels', lv.code, 'listening']"
            >All {{ lv.code }} listening</a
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
    :host {
      display: grid;
      gap: 18px;
    }
    .big {
      padding: 6px 12px;
      font-size: 13px;
    }
    .situation {
      display: grid;
      gap: 4px;
      max-width: 46em;
      padding: 14px 18px;
      border-left: 4px solid var(--brand);
      border-radius: 12px;
      background: var(--surface-2);
    }
    .situation p[lang='bn'] {
      font-family: var(--f-bn-text);
      color: var(--muted);
    }
    .label {
      font-family: var(--f-board);
      font-weight: 700;
      font-size: 14px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .player {
      display: grid;
      gap: 14px;
      padding: clamp(18px, 3vw, 28px);
      background: var(--board);
      border-color: var(--board-line);
      color: var(--board-text);
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
    }
    .stop {
      width: 14px;
      height: 14px;
      border-radius: 2px;
      background: currentColor;
    }
    .slow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      cursor: pointer;
    }
    .slow input {
      width: 18px;
      height: 18px;
      accent-color: var(--board-fg);
    }
    .speakers {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .speakers li {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px;
      border: 1px solid var(--board-line);
      border-radius: 999px;
      font-size: 14px;
      transition: background 0.2s ease;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--board-dim);
    }
    .speakers li.talking {
      background: var(--board-2);
      border-color: var(--board-fg);
    }
    .speakers li.talking .dot {
      background: var(--board-fg);
      animation: pulse 0.8s ease-in-out infinite alternate;
    }
    @keyframes pulse {
      to {
        transform: scale(1.6);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .speakers li.talking .dot {
        animation: none;
      }
    }
    .hint {
      color: var(--board-dim);
      font-size: 14px;
    }
    .toggles {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .toggles .btn {
      color: var(--board-text);
      border-color: var(--board-line);
    }
    .transcript {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .transcript li {
      display: grid;
      grid-template-columns: 110px 1fr auto;
      align-items: start;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--board-2);
      transition: outline-color 0.2s ease;
      outline: 2px solid transparent;
    }
    .transcript li.now {
      outline-color: var(--board-fg);
    }
    .who {
      font-family: var(--f-board);
      font-weight: 700;
      color: var(--board-fg);
    }
    .de {
      font-size: 17px;
    }
    .bn {
      font-family: var(--f-bn-text);
      color: var(--board-text);
    }
    .transcript .en {
      color: var(--board-dim);
      font-size: 14px;
    }
    .listen {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border: 1px solid var(--board-line);
      border-radius: 50%;
      background: transparent;
      color: var(--board-text);
      cursor: pointer;
    }
    @media (max-width: 560px) {
      .transcript li {
        grid-template-columns: 1fr auto;
      }
      .who {
        grid-column: 1 / -1;
      }
    }
    .questions {
      display: grid;
      gap: 12px;
      padding: clamp(18px, 3vw, 28px);
    }
    .pager {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }
  `,
})
export class ListeningLessonPage {
  /** Bound from the :code and :slug route parameters. */
  readonly code = input<string>();
  readonly slug = input<string>();

  protected readonly speech = inject(Speech);
  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  protected readonly level = computed(() => findLevel(this.code()));

  protected readonly lesson = httpResource<ListeningLesson>(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug ? lessonUrl('listening', level.code, slug) : undefined;
  });
  private readonly list = httpResource<LessonSummary[]>(() => {
    const level = this.level();
    return level ? lessonsUrl('listening', level.code) : undefined;
  });

  protected readonly slow = signal(false);
  /** A new recording starts with the transcript hidden and nothing played. */
  protected readonly showTranscript = linkedSignal({
    source: this.slug,
    computation: () => !this.speech.supported,
  });
  protected readonly showTranslation = linkedSignal({
    source: this.slug,
    computation: () => false,
  });
  protected readonly plays = linkedSignal({
    source: this.slug,
    computation: () => 0,
  });

  protected readonly speakerNow = computed(() => {
    const i = this.speech.current();
    return i !== null && this.lesson.hasValue()
      ? this.lesson.value().lines[i]?.speaker
      : null;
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
      ? this.progress.get(lessonKey('listening', level.code, slug))
      : undefined;
  });

  constructor() {
    // Leaving the page stops the voice.
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected play(lesson: ListeningLesson, from = 0): void {
    this.plays.update((n) => n + 1);
    this.speech.speakAll(
      this.spoken(lesson),
      this.slow() ? SLOW : NORMAL,
      from,
    );
  }

  /** Replays one line; it is highlighted in the transcript while it is read. */
  protected playLine(lesson: ListeningLesson, index: number): void {
    this.speech.speakAll(
      this.spoken(lesson).slice(0, index + 1),
      this.slow() ? SLOW : NORMAL,
      index,
    );
  }

  private spoken(lesson: ListeningLesson) {
    return lesson.lines.map((line) => ({
      text: line.de,
      voice: lesson.speakers.find((s) => s.id === line.speaker)?.voice,
    }));
  }

  protected name(lesson: ListeningLesson, speaker: string): string {
    return lesson.speakers.find((s) => s.id === speaker)?.name ?? speaker;
  }

  protected neighbour(step: number): LessonSummary | undefined {
    const i = this.index();
    return i >= 0 && this.list.hasValue()
      ? this.list.value()[i + step]
      : undefined;
  }

  /** Wrong answers go into the mistake notebook. */
  protected note(lesson: ListeningLesson, answer: ExerciseAnswer): void {
    this.mistakes.note(answer, {
      source: 'listening',
      level: lesson.level,
      slug: lesson.slug,
      title: lesson.title,
      material: {
        kind: 'recording',
        lines: lesson.lines.map((line) => ({
          de: line.de,
          label: this.name(lesson, line.speaker),
          voice: lesson.speakers.find((s) => s.id === line.speaker)?.voice,
        })),
      },
    });
  }

  protected finish(score: number, total: number): void {
    const level = this.level();
    const slug = this.slug();
    if (level && slug)
      this.progress.record(
        lessonKey('listening', level.code, slug),
        score,
        total,
      );
  }
}
