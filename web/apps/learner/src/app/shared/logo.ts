import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Amber disc with a short sound wave (the play button from the home page),
 * then the serif wordmark with "Shikhi" in italic.
 */
@Component({
  selector: 'ds-logo',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="logo" routerLink="/" aria-label="Deutsch-Shikhi home">
      <svg class="mark" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="16" />
        <rect x="8.5" y="12.5" width="2.6" height="7" rx="1.3" />
        <rect x="13" y="8.5" width="2.6" height="15" rx="1.3" />
        <rect x="17.5" y="11" width="2.6" height="10" rx="1.3" />
        <rect x="22" y="14" width="2.6" height="4" rx="1.3" />
      </svg>
      @if (showWord()) {
        <span class="word">
          <span class="name"
            >Deutsch<span class="dash">-</span><em>Shikhi</em></span
          >
          @if (showBengali()) {
            <small lang="bn">ডয়েচ শিখি</small>
          }
        </span>
      }
    </a>
  `,
  styles: `
    .logo {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      color: inherit;
      text-decoration: none;
    }
    .mark {
      flex-shrink: 0;
      width: 32px;
      height: 32px;
      transition: transform 0.2s ease;
    }
    .mark circle {
      fill: var(--accent);
    }
    .mark rect {
      fill: var(--on-accent);
    }
    .logo:hover .mark {
      transform: scale(1.06);
    }
    .word {
      display: grid;
    }
    .name {
      font-family: var(--f-display);
      font-size: 26px;
      letter-spacing: -0.01em;
      line-height: 1;
    }
    .dash {
      display: inline-block;
      width: 0;
      overflow: hidden;
    }
    em {
      margin-left: 0.12em;
      color: var(--muted);
    }
    small {
      margin-top: 3px;
      font-family: var(--f-bn);
      font-size: 12px;
      line-height: 1.2;
      color: var(--muted);
    }
  `,
})
export class Logo {
  readonly showWord = input(true);
  readonly showBengali = input(true);
}
