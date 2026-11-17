import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Placeholder for sections that arrive in a later milestone. */
@Component({
  selector: 'ds-coming-soon',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card soon">
      <span class="eyebrow">Gate opens soon</span>
      <h1>{{ heading() }}</h1>
      @if (headingBn()) {
        <p class="bn-display bn">{{ headingBn() }}</p>
      }
      <p class="muted">{{ message() }}</p>
      <p class="muted" lang="bn">এই অংশটি শিগগিরই আসছে।</p>
      <div class="actions">
        <a routerLink="/review" class="btn btn-accent"
          >Review words meanwhile</a
        >
        <a routerLink="/levels/A1/vocabulary" class="btn btn-ghost"
          >Browse vocabulary</a
        >
      </div>
    </section>
  `,
  styles: `
    .soon {
      display: grid;
      gap: 10px;
      justify-items: start;
      max-width: 640px;
      padding: 36px;
    }
    h1 {
      font-size: clamp(30px, 4vw, 42px);
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .bn {
      color: var(--muted);
      font-size: 22px;
      font-weight: 700;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 8px;
    }
  `,
})
export class ComingSoon {
  /** Bound from route data. */
  readonly heading = input('Coming soon');
  readonly headingBn = input('');
  readonly message = input('This section is being built.');
}
