import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LEVELS } from '../data/levels';

/** The six CEFR levels drawn as stations on an S-Bahn line. */
@Component({
  selector: 'ds-route-line',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="line" aria-label="Levels">
      @for (level of levels; track level.code) {
        <a
          class="stop"
          [class.live]="level.hasVocabulary"
          [class.here]="level.code === current()"
          [attr.aria-current]="level.code === current() ? 'page' : null"
          [routerLink]="['/levels', level.code]"
        >
          <span class="dot">{{ level.code }}</span>
          <strong>{{ level.de }}</strong>
          <span class="bn">{{ level.nameBn }}</span>
          <small>{{ level.hasVocabulary ? 'Live now' : 'Coming next' }}</small>
        </a>
      }
    </nav>
  `,
  styles: `
    .line {
      position: relative;
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      padding-top: 18px;
    }
    .line::before {
      content: '';
      position: absolute;
      left: 8%;
      right: 8%;
      top: 40px;
      height: 2px;
      border-radius: 99px;
      background: linear-gradient(
        90deg,
        var(--accent) 0 33.3%,
        var(--line) 33.3%
      );
    }
    .stop {
      position: relative;
      display: grid;
      justify-items: center;
      gap: 6px;
      padding: 0 6px;
      color: inherit;
      text-align: center;
      text-decoration: none;
    }
    .dot {
      z-index: 1;
      display: grid;
      place-items: center;
      width: 46px;
      height: 46px;
      border-radius: 50%;
      border: 1px solid var(--line-strong);
      background: var(--bg);
      color: var(--muted);
      font-family: var(--f-display);
      font-size: 19px;
      transition: transform 0.2s ease;
    }
    .live .dot {
      border-color: var(--accent);
      color: var(--accent);
    }
    .here .dot {
      background: var(--accent);
      color: var(--on-accent);
      transform: scale(1.12);
    }
    .stop:hover .dot {
      transform: scale(1.15);
    }
    strong {
      font-family: var(--f-display);
      font-weight: 400;
      font-size: 20px;
      margin-top: 4px;
    }
    .bn {
      font-family: var(--f-bn);
      color: var(--muted);
      font-size: 15px;
    }
    small {
      color: var(--muted);
      font-size: 13px;
    }
    @media (max-width: 760px) {
      .line {
        grid-template-columns: minmax(0, 1fr);
        gap: 18px;
        padding: 0 0 0 8px;
      }
      .line::before {
        left: 30px;
        right: auto;
        top: 24px;
        bottom: 24px;
        width: 2px;
        height: auto;
        background: linear-gradient(
          180deg,
          var(--accent) 0 33.3%,
          var(--line) 33.3%
        );
      }
      .stop {
        grid-template-columns: 46px minmax(0, 1fr);
        justify-items: start;
        align-items: center;
        column-gap: 16px;
        row-gap: 0;
        text-align: left;
      }
      .dot {
        grid-row: span 3;
      }
      strong {
        margin-top: 0;
      }
    }
  `,
})
export class RouteLine {
  /** Level highlighted as the current station. */
  readonly current = input<string>('A1');
  protected readonly levels = LEVELS;
}
