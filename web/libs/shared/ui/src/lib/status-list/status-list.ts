import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface StatusItem {
  label: string;
  /** null while the check is still running. */
  up: boolean | null;
  detail?: string;
}

/** A compact list of named checks with an up / down / checking state. */
@Component({
  selector: 'ds-status-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="status-list">
      @for (item of items(); track item.label) {
        <li>
          <span
            class="dot"
            [class.up]="item.up === true"
            [class.down]="item.up === false"
            aria-hidden="true"
          ></span>
          <span class="label">{{ item.label }}</span>
          <span class="detail">
            @switch (item.up) {
              @case (true) {
                {{ item.detail ?? 'running' }}
              }
              @case (false) {
                not reachable
              }
              @default {
                checking…
              }
            }
          </span>
        </li>
      }
    </ul>
  `,
  styleUrl: './status-list.css',
})
export class StatusList {
  readonly items = input.required<StatusItem[]>();
}
