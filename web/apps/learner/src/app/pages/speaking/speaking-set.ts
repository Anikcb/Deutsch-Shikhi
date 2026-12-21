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
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { SpeakingSet, lessonUrl } from '../../data/lessons';
import { findLevel } from '../../data/levels';
import { Recorder } from '../../data/recorder';
import { Speech } from '../../data/speech';
import { Icon } from '../../shared/icon';

/**
 * One set of Sprechen tasks (/levels/A1/speaking/sich-vorstellen). For each card the learner
 * answers aloud, recording it if they like, then compares with a model answer and ticks what
 * they got right. The ticks are the result: nobody else hears the recording.
 */
@Component({
  selector: 'ds-speaking-set',
  imports: [RouterLink, Icon],
  providers: [Recorder],
  templateUrl: './speaking-set.html',
  styleUrl: './speaking-set.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeakingSetPage {
  /** Bound from the route parameters. */
  readonly code = input<string>();
  readonly slug = input<string>();

  protected readonly speech = inject(Speech);
  protected readonly recorder = inject(Recorder);
  private readonly progress = inject(LessonProgress);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly set = httpResource<SpeakingSet>(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug ? lessonUrl('speaking', level.code, slug) : undefined;
  });

  /** The card on screen; -1 is the introduction, one past the last card the result. */
  protected readonly step = signal(-1);
  protected readonly revealed = signal(false);
  protected readonly showPartner = signal(false);
  /** Ticked checks as "card:check". */
  protected readonly ticked = signal<ReadonlySet<string>>(new Set());

  protected readonly card = computed(() =>
    this.set.hasValue() ? this.set.value().cards[this.step()] : undefined,
  );
  /** The model answer in one go, for the voice. */
  protected readonly modelText = computed(
    () =>
      this.card()
        ?.model.map((m) => m.de)
        .join(' ') ?? '',
  );
  protected readonly timer = computed(() => {
    const s = this.recorder.seconds();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  protected readonly checks = computed(() =>
    this.set.hasValue()
      ? this.set
          .value()
          .cards.flatMap((card, c) =>
            card.checks.map((text, i) => ({ text, key: `${c}:${i}`, card: c })),
          )
      : [],
  );
  protected readonly todo = computed(() =>
    this.checks().filter((c) => !this.ticked().has(c.key)),
  );

  constructor() {
    effect(() => {
      this.code();
      this.slug();
      untracked(() => this.show(-1));
    });
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected start(): void {
    this.ticked.set(new Set());
    this.show(0);
    this.focusHeading();
  }

  protected next(): void {
    this.show(this.step() + 1);
    if (!this.card()) this.finish();
    this.focusHeading();
  }

  protected record(): void {
    this.speech.stop();
    void this.recorder.start();
  }

  protected toggle(key: string): void {
    this.ticked.update((all) => {
      const next = new Set(all);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  private finish(): void {
    const level = this.level();
    const slug = this.slug();
    if (!level || !slug) return;
    const total = this.checks().length;
    this.progress.record(
      lessonKey('speaking', level.code, slug),
      total - this.todo().length,
      total,
    );
  }

  private show(step: number): void {
    this.speech.stop();
    this.recorder.reset();
    this.revealed.set(false);
    this.showPartner.set(!this.speech.supported);
    this.step.set(step);
  }

  private focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
