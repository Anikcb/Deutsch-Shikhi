import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Exercise, rightAnswer } from '../../data/lessons';
import { findLevel } from '../../data/levels';
import {
  Material,
  Mistake,
  MistakeSource,
  Mistakes,
  RIGHT_NEEDED,
} from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { DictationCard } from '../../shared/dictation-card';
import { ExerciseSet } from '../../shared/exercise-set';
import { Icon } from '../../shared/icon';
import { RichText } from '../../shared/rich-text';

/** Questions in one go; the rest is offered afterwards. */
const SESSION = 10;

const SOURCES: Record<MistakeSource, { en: string; bn: string }> = {
  grammar: { en: 'Grammar', bn: 'ব্যাকরণ' },
  reading: { en: 'Reading', bn: 'পড়া' },
  listening: { en: 'Listening', bn: 'শোনা' },
  articles: { en: 'der · die · das', bn: 'আর্টিকেল' },
  dictation: { en: 'Dictation', bn: 'শুনে লেখা' },
  tests: { en: 'Mock exam', bn: 'মক পরীক্ষা' },
};

const DATE = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/**
 * The mistake notebook of one level (/levels/A1/mistakes): everything answered wrong, and a
 * practice round of what is due. Opening another level, or another account, starts afresh.
 */
@Component({
  selector: 'ds-mistakes',
  imports: [RouterLink, Icon, RichText, ExerciseSet, DictationCard],
  templateUrl: './mistakes.html',
  styleUrl: './mistakes.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MistakesPage {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  private readonly store = inject(Mistakes);
  protected readonly inAccount = computed(() => this.store.owner() !== null);
  private readonly injector = inject(Injector);
  protected readonly speech = inject(Speech);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly sources = SOURCES;
  protected readonly rightNeeded = RIGHT_NEEDED;

  protected readonly level = computed(() => findLevel(this.code()));
  /** Read again whenever a round starts or ends, so "today" is right after midnight too. */
  private readonly now = signal(Date.now());

  protected readonly all = computed(() => {
    const level = this.level();
    return level ? this.store.ofLevel(level.code) : [];
  });
  protected readonly due = computed(() => {
    const level = this.level();
    return level
      ? this.store.due(level.code, this.now()).filter((m) => this.askable(m))
      : [];
  });
  /** The day something is due again, when nothing is now. */
  protected readonly nextDay = computed(() => {
    const times = this.all()
      .filter((m) => m.due > this.now())
      .map((m) => m.due);
    if (!times.length) return null;
    const next = new Date(Math.min(...times));
    const tomorrow = new Date(this.now());
    tomorrow.setDate(tomorrow.getDate() + 1);
    return next.toDateString() === tomorrow.toDateString()
      ? 'tomorrow'
      : `on ${DATE.format(next)}`;
  });

  /** The questions of the running round, as they were when it started. */
  protected readonly round = linkedSignal<unknown, Mistake[] | null>({
    source: () => [this.code(), this.store.owner()].join('/'),
    computation: () => null,
  });
  protected readonly index = signal(0);
  protected readonly right = signal(0);
  protected readonly fixed = signal(0);
  /** True once the question on screen has been answered. */
  protected readonly answered = signal(false);

  protected readonly current = computed(() => this.round()?.[this.index()]);
  protected readonly exercises = computed<Exercise[]>(() => {
    const task = this.current()?.task;
    return task && task.type !== 'dictation' ? [task] : [];
  });
  protected readonly dictation = computed(() => {
    const task = this.current()?.task;
    return task?.type === 'dictation' ? task : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected start(): void {
    this.now.set(Date.now());
    this.round.set(this.due().slice(0, SESSION));
    this.index.set(0);
    this.right.set(0);
    this.fixed.set(0);
    this.answered.set(false);
    this.focusHeading();
  }

  /** Counts at once, so leaving before "Next" does not lose the answer. */
  protected record(mistake: Mistake, right: boolean, yours: string): void {
    this.answered.set(true);
    if (right) this.right.update((n) => n + 1);
    if (this.store.answer(mistake.id, right, yours) === 'fixed')
      this.fixed.update((n) => n + 1);
  }

  protected next(): void {
    this.speech.stop();
    this.answered.set(false);
    this.index.update((i) => i + 1);
    this.now.set(Date.now());
    this.focusHeading();
  }

  protected close(): void {
    this.speech.stop();
    this.now.set(Date.now());
    this.round.set(null);
  }

  protected remove(mistake: Mistake): void {
    this.store.remove(mistake.id);
  }

  protected play(material: Material): void {
    this.speech.speakAll(
      material.lines.map((l) => ({ text: l.de, voice: l.voice })),
    );
  }

  /** A recording's words would give the answer away, unless they are all there is. */
  protected showLines(material: Material): boolean {
    return (
      material.kind === 'text' || this.answered() || !this.speech.supported
    );
  }

  /** The question as one line for the list; a dictation sentence stays hidden. */
  protected question({ task }: Mistake): string {
    return task.type === 'dictation'
      ? 'A sentence to write down'
      : task.prompt.replace(/___/g, '…');
  }

  protected answer({ task }: Mistake): string {
    return task.type === 'dictation' ? task.text : rightAnswer(task);
  }

  /** Dictation needs a voice, so it waits for a browser that has one. */
  private askable(mistake: Mistake): boolean {
    return mistake.task.type !== 'dictation' || this.speech.supported;
  }

  private focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
