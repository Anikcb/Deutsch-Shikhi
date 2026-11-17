import { ChangeDetectionStrategy, Component } from '@angular/core';
import { StatusList } from '@deutsch-shikhi/shared/ui';
import { injectSystemStatus } from './system-status';

@Component({
  selector: 'ds-status',
  imports: [StatusList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wrap status">
      <span class="eyebrow">System status</span>
      <h1>Every service, through the gateway.</h1>
      <p class="muted">
        Each backend service answers its info endpoint through the API gateway.
      </p>
      <ds-status-list [items]="status()" />
    </section>
  `,
  styles: `
    .status {
      display: grid;
      gap: 14px;
      max-width: 720px;
      padding-block: 56px 72px;
    }
    h1 {
      font-size: clamp(30px, 4vw, 44px);
      font-weight: 800;
      letter-spacing: -0.03em;
    }
  `,
})
export class Status {
  protected readonly status = injectSystemStatus();
}
