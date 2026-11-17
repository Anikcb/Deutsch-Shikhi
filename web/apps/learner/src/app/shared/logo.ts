import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Wordmark with a tilted mark in the colours of both flags. */
@Component({
  selector: 'ds-logo',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="logo" routerLink="/" aria-label="Deutsch-Shikhi home">
      <span class="mark" aria-hidden="true">
        <i style="background: #141414"></i><i style="background: #006a4e"></i>
        <i style="background: #dd0000"></i><i style="background: #ffce00"></i>
      </span>
      @if (showWord()) {
        <span class="word">
          Deutsch-Shikhi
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
      gap: 10px;
      color: inherit;
      text-decoration: none;
    }
    .mark {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      width: 36px;
      height: 36px;
      border-radius: 10px;
      overflow: hidden;
      transform: rotate(-8deg);
      flex-shrink: 0;
    }
    .mark i {
      display: block;
    }
    .word {
      font-family: var(--f-display);
      font-weight: 800;
      font-size: 20px;
      letter-spacing: -0.02em;
      line-height: 1.1;
    }
    small {
      display: block;
      font-family: var(--f-bn);
      font-weight: 500;
      font-size: 12px;
      opacity: 0.7;
    }
  `,
})
export class Logo {
  readonly showWord = input(true);
  readonly showBengali = input(true);
}
