import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { Exercise, ExerciseAnswer, isCorrect, rightAnswer } from '../data/lessons';
import { RichText } from './rich-text';

/**
 * Runs a lesson's exercises one at a time: pick an option or type the gap, see why it is
 * right or wrong (in English and Bengali), then go on. Emits the score after the last one.
 */
@Component({
  selector: 'ds-exercise-set',
  imports: [RichText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (finished() && single()) {
      <!-- The page around it goes on. -->
    } @else if (finished()) {
      <div class="done">
        <p class="score">{{ correct() }} / {{ exercises().length }}</p>
        <p class="bn-display">
          @if (correct() === exercises().length) {
            দারুণ! সব উত্তর সঠিক।
          } @else {
            ভালো চেষ্টা! আবার চেষ্টা করলে আরও ভালো হবে।
          }
        </p>
        <button type="button" class="btn btn-ghost" (click)="restart()">
          Try again
        </button>
      </div>
    } @else if (current(); as ex) {
      @if (!single()) {
        <p class="muted counter">
          {{ label() }} {{ index() + 1 }} of {{ exercises().length }} · score
          {{ correct() }}
        </p>
        <div class="bar" aria-hidden="true">
          <span [style.width.%]="progress()"></span>
        </div>
      }
      @if (ex.instruction) {
        <p class="instruction">
          <ds-rich [text]="ex.instruction.en" />
          <span lang="bn"> · <ds-rich [text]="ex.instruction.bn" /></span>
        </p>
      }
      <p class="prompt" lang="de">
        @for (part of promptParts(); track $index; let last = $last) {
          {{ part }}
          @if (!last) {
            <span class="gap" [class.filled]="checked()">{{
              checked() ? rightText() : '…'
            }}</span>
          }
        }
      </p>

      @if (ex.type === 'choice') {
        <div class="options" role="group" aria-label="Answers">
          @for (option of ex.options; track $index) {
            <button
              type="button"
              class="option"
              [class.right]="checked() && $index === ex.answer"
              [class.wrong]="
                checked() && chosen() === $index && $index !== ex.answer
              "
              [disabled]="checked()"
              (click)="choose($index)"
              lang="de"
            >
              {{ option }}
            </button>
          }
        </div>
      } @else {
        <form class="fill" (submit)="check($event)">
          <label class="sr-only" [for]="inputId">Your answer</label>
          <input
            #typed
            [id]="inputId"
            class="input"
            lang="de"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder="Type the missing word"
            [value]="typedText()"
            [disabled]="checked()"
            (input)="typedText.set(typed.value)"
          />
          @if (!checked()) {
            <button
              type="submit"
              class="btn btn-brand"
              [disabled]="!typedText().trim()"
            >
              Check
            </button>
          }
        </form>
      }

      @if (checked()) {
        <div class="feedback" [class.ok]="wasRight()" role="status">
          <p class="verdict">
            @if (wasRight()) {
              Richtig! · সঠিক!
            } @else {
              Not quite. The answer is: <b lang="de">{{ rightText() }}</b>
            }
          </p>
          <p><ds-rich [text]="ex.explain.en" /></p>
          <p lang="bn"><ds-rich [text]="ex.explain.bn" /></p>
          <button type="button" class="btn btn-accent" (click)="next()">
            {{
              index() + 1 === exercises().length && !single()
                ? 'See result'
                : 'Next'
            }}
          </button>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 14px;
    }
    .counter {
      font-size: 14px;
    }
    .bar {
      height: 6px;
      border-radius: 999px;
      background: var(--surface-2);
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--accent);
      transition: width 0.3s ease;
    }
    .instruction {
      color: var(--muted);
      font-size: 15px;
    }
    .prompt {
      font-family: var(--f-display);
      font-size: clamp(22px, 3vw, 28px);
      font-weight: 700;
      line-height: 1.35;
    }
    .gap {
      display: inline-block;
      min-width: 3.5em;
      padding: 0 8px;
      border-bottom: 3px solid var(--accent);
      color: var(--muted);
      text-align: center;
    }
    .gap.filled {
      color: var(--green);
      border-color: var(--green);
    }
    .options {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 10px;
    }
    .option {
      min-height: 52px;
      padding: 10px 14px;
      border: 1.5px solid var(--line);
      border-radius: 12px;
      background: var(--surface);
      color: var(--fg);
      font: inherit;
      font-weight: 600;
      font-size: 17px;
      text-align: left;
      cursor: pointer;
    }
    .option:hover:not(:disabled) {
      border-color: var(--brand);
    }
    .option:disabled {
      cursor: default;
    }
    .option.right {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .option.wrong {
      border-color: var(--accent);
      background: var(--accent-soft);
    }
    .fill {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .fill .input {
      flex: 1 1 220px;
      font-size: 18px;
    }
    .feedback {
      display: grid;
      gap: 8px;
      justify-items: start;
      padding: 16px 18px;
      border-radius: 12px;
      border-left: 4px solid var(--accent);
      background: var(--accent-soft);
    }
    .feedback.ok {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .verdict {
      font-weight: 700;
    }
    .done {
      display: grid;
      gap: 8px;
      justify-items: center;
      padding: 12px 0;
      text-align: center;
    }
    .score {
      font-family: var(--f-board);
      font-size: 56px;
      font-weight: 700;
      line-height: 1;
    }
  `,
})
export class ExerciseSet {
  readonly exercises = input.required<Exercise[]>();
  /** Word shown in the counter, e.g. "Exercise" or "Question". */
  readonly label = input('Exercise');
  /** Shows one question on its own, for a page that counts and scores itself. */
  readonly single = input(false);
  /** Emitted for every answer as soon as it is checked. */
  readonly answered = output<ExerciseAnswer>();
  /** Emitted once, after the last exercise, with the number answered right. */
  readonly completed = output<{ score: number; total: number }>();

  private static nextId = 0;
  protected readonly inputId = `exercise-input-${ExerciseSet.nextId++}`;

  /** Everything restarts when another lesson's exercises arrive. */
  protected readonly index = linkedSignal({
    source: this.exercises,
    computation: () => 0,
  });
  protected readonly correct = linkedSignal({
    source: this.exercises,
    computation: () => 0,
  });
  protected readonly chosen = signal<number | null>(null);
  protected readonly typedText = signal('');
  protected readonly checked = signal(false);
  protected readonly wasRight = signal(false);

  protected readonly current = computed(() => this.exercises()[this.index()]);
  protected readonly finished = computed(
    () =>
      this.exercises().length > 0 && this.index() >= this.exercises().length,
  );
  protected readonly progress = computed(
    () => (this.index() / Math.max(1, this.exercises().length)) * 100,
  );
  protected readonly promptParts = computed(() => {
    const ex = this.current();
    // A prompt without ___ (e.g. "Choose the correct sentence") has no gap.
    return ex ? ex.prompt.split('___') : [];
  });
  protected readonly rightText = computed(() => {
    const ex = this.current();
    return ex ? rightAnswer(ex) : '';
  });

  protected choose(option: number): void {
    const ex = this.current();
    if (!ex || this.checked()) return;
    this.chosen.set(option);
    this.settle(ex, isCorrect(ex, option), ex.type === 'choice' ? ex.options[option] : '');
  }

  protected check(event: Event): void {
    event.preventDefault();
    const ex = this.current();
    if (!ex || this.checked() || !this.typedText().trim()) return;
    this.settle(ex, isCorrect(ex, this.typedText()), this.typedText().trim());
  }

  protected next(): void {
    this.index.update((i) => i + 1);
    this.chosen.set(null);
    this.typedText.set('');
    this.checked.set(false);
    this.wasRight.set(false);
    if (this.finished()) {
      this.completed.emit({
        score: this.correct(),
        total: this.exercises().length,
      });
    }
  }

  protected restart(): void {
    this.index.set(0);
    this.correct.set(0);
  }

  private settle(exercise: Exercise, right: boolean, yours: string): void {
    this.wasRight.set(right);
    this.checked.set(true);
    if (right) this.correct.update((c) => c + 1);
    this.answered.emit({ exercise, right, yours });
  }
}
