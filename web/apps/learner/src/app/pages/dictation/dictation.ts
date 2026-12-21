import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DictationSentence,
  WordResult,
  checkDictation,
  dictationWords,
  isPerfect,
  pickSentences,
} from '../../data/dictation';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { findLevel } from '../../data/levels';
import { Speech } from '../../data/speech';
import {
  VocabularyEntry,
  spokenForm,
  vocabularyUrl,
} from '../../data/vocabulary';
import { Icon } from '../../shared/icon';

const NORMAL = 0.9;
const SLOW = 0.6;

/** Diktat: the browser reads an example sentence of the level, and the learner writes it down. */
@Component({
  selector: 'ds-dictation',
  imports: [RouterLink, Icon],
  templateUrl: './dictation.html',
  styleUrl: './dictation.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dictation {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  private readonly progress = inject(LessonProgress);
  private readonly injector = inject(Injector);
  protected readonly speech = inject(Speech);
  protected readonly letters = ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'];
  protected readonly spoken = spokenForm;

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly words = httpResource<VocabularyEntry[]>(() => {
    const level = this.level();
    return level?.hasVocabulary ? vocabularyUrl(level.code) : undefined;
  });

  /** This round's sentences; a new level (same page, other :code) starts over. */
  protected readonly round = linkedSignal<unknown, DictationSentence[] | null>({
    source: this.level,
    computation: () => null,
  });
  protected readonly index = signal(0);
  protected readonly answer = signal('');
  /** The checked answer, word by word; null while the learner is still writing. */
  protected readonly result = signal<WordResult[] | null>(null);
  protected readonly missed = signal<DictationSentence[]>([]);

  protected readonly sentence = computed(() => this.round()?.[this.index()]);
  protected readonly wordCount = computed(
    () => dictationWords(this.sentence()?.text ?? '').length,
  );
  protected readonly perfect = computed(() => {
    const result = this.result();
    return !!result && isPerfect(result);
  });
  protected readonly last = computed(
    () => this.index() + 1 === this.round()?.length,
  );
  protected readonly finished = computed(() => {
    const round = this.round();
    return !!round?.length && this.index() >= round.length;
  });
  protected readonly score = computed(
    () => (this.round()?.length ?? 0) - this.missed().length,
  );
  protected readonly best = computed(() => {
    const level = this.level();
    return level && this.progress.get(lessonKey('dictation', level.code));
  });

  private readonly field =
    viewChild<ElementRef<HTMLInputElement>>('answerField');
  private readonly nextButton =
    viewChild<ElementRef<HTMLButtonElement>>('nextButton');

  constructor() {
    effect(() => {
      if (this.round() === null) {
        // Also when the level changes while a sentence is being read.
        untracked(() => this.speech.stop());
        if (this.words.hasValue()) this.startRound();
      }
    });
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected startRound(): void {
    const words = this.words.hasValue() ? this.words.value() : [];
    this.round.set(pickSentences(words, this.level()?.code ?? ''));
    this.index.set(0);
    this.missed.set([]);
    this.clear();
  }

  protected play(sentence: DictationSentence, slow = false): void {
    this.speech.speak(sentence.text, undefined, slow ? SLOW : NORMAL);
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
    const sentence = this.sentence();
    if (!sentence || this.result()) return;
    const result = checkDictation(sentence.text, answer);
    this.result.set(result);
    if (!isPerfect(result)) this.missed.update((all) => [...all, sentence]);
    // Enter then goes on to the next sentence.
    this.focusLater(() => this.nextButton());
  }

  protected next(): void {
    this.index.update((i) => i + 1);
    this.clear();
    const sentence = this.sentence();
    if (sentence) {
      this.speech.speak(sentence.text, undefined, NORMAL);
      this.focusLater(() => this.field());
      return;
    }
    this.speech.stop();
    const level = this.level();
    const total = this.round()?.length;
    if (level && total) {
      this.progress.record(
        lessonKey('dictation', level.code),
        this.score(),
        total,
      );
    }
  }

  private clear(): void {
    this.answer.set('');
    this.result.set(null);
  }

  private focusLater(
    element: () => ElementRef<HTMLElement> | undefined,
  ): void {
    afterNextRender(() => element()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
