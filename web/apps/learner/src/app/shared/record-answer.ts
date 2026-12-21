import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { Recorder } from '../data/recorder';
import { Speech } from '../data/speech';
import { Icon } from './icon';

/** Records an answer said aloud and plays it back; where that is not possible it says so. */
@Component({
  selector: 'ds-record-answer',
  imports: [Icon],
  templateUrl: './record-answer.html',
  styleUrl: './record-answer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordAnswer {
  readonly recorder = input.required<Recorder>();
  /** True while the microphone is in use for another answer. */
  readonly disabled = input(false);

  private readonly speech = inject(Speech);

  protected readonly timer = computed(() => {
    const s = this.recorder().seconds();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  protected record(): void {
    // The voice must not be in the recording.
    this.speech.stop();
    void this.recorder().start();
  }
}
