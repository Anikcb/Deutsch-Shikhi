import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { emphasisParts } from '../data/lessons';

/** Lesson text with **bold** markers shown as bold, without rendering any HTML from content. */
@Component({
  selector: 'ds-rich',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (part of parts(); track $index) {
    @if (part.bold) {
      <b>{{ part.text }}</b>
    } @else {
      {{ part.text }}
    }
  }`,
  styles: `
    b {
      font-weight: 700;
      color: var(--accent);
    }
  `,
})
export class RichText {
  readonly text = input.required<string>();
  protected readonly parts = computed(() => emphasisParts(this.text()));
}
