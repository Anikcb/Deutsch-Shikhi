import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import {
  DictationTask,
  WordResult,
  checkDictation,
  isPerfect,
} from '../data/dictation';
import { Speech } from '../data/speech';
import { Icon } from './icon';

/** Speed of the voice, also for the page that reads the next sentence by itself. */
export const DICTATION_RATE = 0.9;
const SLOW = 0.6;

export interface DictationAnswer {
  perfect: boolean;
  /** What the learner wrote; empty when they asked for the sentence. */
  yours: string;
}

/** One sentence to hear and write down, then compared with the original letter by letter. */
@Component({
  selector: 'ds-dictation-card',
  imports: [Icon],
  templateUrl: './dictation-card.html',
  styleUrl: './dictation-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationCard {
  readonly task = input.required<DictationTask>();
  readonly nextLabel = input('Next');
  /** Emitted once per sentence, as soon as the answer is checked. */
  readonly checked = output<DictationAnswer>();
  readonly next = output<void>();

  private static nextId = 0;
  protected readonly inputId = `dictation-${DictationCard.nextId++}`;
  protected readonly letters = ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'];

  private readonly injector = inject(Injector);
  private readonly speech = inject(Speech);
  /** The page may build the task anew on every change; only another sentence starts over. */
  private readonly text = computed(() => this.task().text);

  protected readonly answer = linkedSignal({
    source: this.text,
    computation: () => '',
  });
  /** The checked answer, word by word; null while the learner is still writing. */
  protected readonly result = linkedSignal<string, WordResult[] | null>({
    source: this.text,
    computation: () => null,
  });
  protected readonly perfect = computed(() => {
    const result = this.result();
    return !!result && isPerfect(result);
  });

  private readonly field =
    viewChild<ElementRef<HTMLInputElement>>('answerField');
  private readonly nextButton =
    viewChild<ElementRef<HTMLButtonElement>>('nextButton');

  constructor() {
    let first = true;
    effect(() => {
      this.text();
      // Opening the page must not pull a phone's keyboard up; the next sentences may.
      if (!first) this.focusLater(() => this.field());
      first = false;
    });
  }

  protected play(slow = false): void {
    this.speech.speak(
      this.task().text,
      undefined,
      slow ? SLOW : DICTATION_RATE,
    );
    if (!this.result()) this.field()?.nativeElement.focus();
  }

  /** Puts a letter that many keyboards lack where the cursor is. */
  protected insert(letter: string): void {
    const field = this.field()?.nativeElement;
    if (!field) return;
    field.setRangeText(
      letter,
      field.selectionStart ?? field.value.length,
      field.selectionEnd ?? field.value.length,
      'end',
    );
    this.answer.set(field.value);
    field.focus();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.answer().trim()) this.check(this.answer());
  }

  /** Checks the answer; an empty one means the learner asked for the sentence. */
  protected check(answer: string): void {
    if (this.result()) return;
    const result = checkDictation(this.text(), answer);
    this.result.set(result);
    this.checked.emit({ perfect: isPerfect(result), yours: answer.trim() });
    // Enter then goes on to the next sentence.
    this.focusLater(() => this.nextButton());
  }

  private focusLater(element: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => element()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
