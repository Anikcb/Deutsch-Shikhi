import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DictationSentence,
  dictationTask,
  dictationWords,
  pickSentences,
} from '../../data/dictation';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { findLevel } from '../../data/levels';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { VocabularyEntry, vocabularyUrl } from '../../data/vocabulary';
import {
  DICTATION_RATE,
  DictationAnswer,
  DictationCard,
} from '../../shared/dictation-card';
import { Icon } from '../../shared/icon';

/** Diktat: the browser reads an example sentence of the level, and the learner writes it down. */
@Component({
  selector: 'ds-dictation',
  imports: [RouterLink, Icon, DictationCard],
  templateUrl: './dictation.html',
  styleUrl: './dictation.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dictation {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  protected readonly speech = inject(Speech);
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
  protected readonly missed = signal<DictationSentence[]>([]);

  protected readonly sentence = computed(() => this.round()?.[this.index()]);
  protected readonly task = computed(() => {
    const sentence = this.sentence();
    return sentence && dictationTask(sentence);
  });
  protected readonly wordCount = computed(
    () => dictationWords(this.sentence()?.text ?? '').length,
  );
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
  }

  protected play(sentence: DictationSentence): void {
    this.speech.speak(sentence.text, undefined, DICTATION_RATE);
  }

  /** A sentence with mistakes goes into the mistake notebook. */
  protected note(
    sentence: DictationSentence,
    { perfect, yours }: DictationAnswer,
  ): void {
    if (perfect) return;
    this.missed.update((all) => [...all, sentence]);
    this.mistakes.add({
      source: 'dictation',
      level: sentence.entry.level,
      task: dictationTask(sentence),
      yours,
    });
  }

  protected next(): void {
    this.index.update((i) => i + 1);
    const sentence = this.sentence();
    if (sentence) {
      this.play(sentence);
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
}
