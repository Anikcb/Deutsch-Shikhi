import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { ExamTask, checkKey } from '../../data/mock-exam';
import { Recorder } from '../../data/recorder';
import { wordCount } from '../../data/schreiben';
import { Speech } from '../../data/speech';
import { Icon } from '../../shared/icon';
import { RecordAnswer } from '../../shared/record-answer';

/**
 * An exam task without a question: a message to write or something to say. During the exam it
 * takes the answer; afterwards it shows a model answer, and the learner ticks what they got right.
 */
@Component({
  selector: 'ds-own-task',
  imports: [Icon, RecordAnswer],
  templateUrl: './own-task.html',
  styleUrl: './own-task.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnTask {
  readonly task = input.required<ExamTask>();
  /** answer: in the exam; check: comparing with the model; review: the ticks are final. */
  readonly stage = input.required<'answer' | 'check' | 'review'>();
  /** The message written so far. */
  readonly text = input('');
  readonly ticked = input<readonly string[]>([]);
  /** Speaking tasks only. */
  readonly recorder = input<Recorder>();
  /** True while any answer is being recorded: the partner must not talk into it. */
  readonly recording = input(false);

  readonly textChange = output<string>();
  /** The key of the check (see checkKey) that was ticked or unticked. */
  readonly tick = output<string>();

  protected readonly speech = inject(Speech);
  protected readonly written = computed(() => wordCount(this.text()));
  protected readonly checks = computed(() =>
    (this.task().checks ?? []).map((check, i) => {
      const key = checkKey(this.task(), i);
      return { ...check, key, ticked: this.ticked().includes(key) };
    }),
  );

  protected listen(): void {
    const model = this.task().model ?? [];
    this.speech.speak(model.map((m) => m.de).join(' '));
  }
}
