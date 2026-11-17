import { ChangeDetectionStrategy, Component } from '@angular/core';
import { StatusList } from '@deutsch-shikhi/shared/ui';
import { injectSystemStatus } from './system-status';

@Component({
  selector: 'ds-home',
  imports: [StatusList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="intro">
      <h1>Content and review</h1>
      <p class="muted">
        Vocabulary import, grammar editor, tests and the teacher review queue
        will live here.
      </p>
    </section>

    <section class="card">
      <h2>System status</h2>
      <p class="muted">Each service answers through the API gateway.</p>
      <ds-status-list [items]="status()" />
    </section>
  `,
  styles: `
    .intro {
      padding: 2rem 0 1.5rem;
    }
    h1 {
      margin: 0 0 0.5rem;
    }
  `,
})
export class Home {
  protected readonly status = injectSystemStatus();
}
