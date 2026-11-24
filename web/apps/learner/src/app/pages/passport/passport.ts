import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { CurrentLevel } from '../../data/current-level';
import { Passport } from '../../data/passport';

/** The learner's Reisepass: one stamp per milestone, earned or still to reach. */
@Component({
  selector: 'ds-passport',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-head">
      <div>
        <h1>Reisepass</h1>
        <p class="bn-display">
          আপনার পাসপোর্ট · {{ passport.earnedCount() }} of
          {{ passport.stamps().length }} stamps
        </p>
      </div>
      <a
        class="btn btn-accent"
        [routerLink]="['/levels', level(), 'flashcards']"
        >Keep travelling</a
      >
    </div>

    <section class="cover" aria-label="Passport">
      <div class="cover-top">
        <span>Bundesrepublik Deutsch-Shikhi</span>
        <span lang="bn">ডয়েচ-শিখি</span>
      </div>
      <p class="cover-title">REISEPASS</p>
      <dl>
        <div>
          <dt>Name</dt>
          <dd>{{ user()?.displayName ?? 'Learner' }}</dd>
        </div>
        <div>
          <dt>Route</dt>
          <dd>DAC → DE</dd>
        </div>
        <div>
          <dt>Stamps</dt>
          <dd>{{ passport.earnedCount() }} / {{ passport.stamps().length }}</dd>
        </div>
      </dl>
      @if (passport.next(); as next) {
        <p class="next">
          Next stop: <b>{{ next.city }}</b> · {{ next.goal.en }} ({{
            next.value
          }}/{{ next.target }})
        </p>
      } @else {
        <p class="next">Every stamp collected. Willkommen in Deutschland!</p>
      }
    </section>

    <ul class="stamps">
      @for (stamp of passport.stamps(); track stamp.id; let i = $index) {
        <li class="card page" [class.earned]="stamp.earned">
          <div
            class="stamp"
            [style.--tilt]="tilt(i)"
            [style.--ink]="ink(i)"
            aria-hidden="true"
          >
            <span class="code">{{ stamp.code }}</span>
            <span class="city">{{ stamp.city }}</span>
            @if (stamp.earnedAt) {
              <span class="date">{{
                stamp.earnedAt | date: 'dd MMM yyyy'
              }}</span>
            }
          </div>
          <div class="about">
            <h2>{{ stamp.city }} · {{ stamp.title.en }}</h2>
            <p class="bn" lang="bn">{{ stamp.title.bn }}</p>
            <p class="goal muted">{{ stamp.goal.en }}</p>
            @if (stamp.earned) {
              <span class="chip c-green">Stamped</span>
            } @else {
              <div
                class="meter"
                role="progressbar"
                [attr.aria-valuenow]="stamp.value"
                [attr.aria-valuemax]="stamp.target"
                [attr.aria-label]="stamp.goal.en"
              >
                <span
                  [style.width.%]="(stamp.value / stamp.target) * 100"
                ></span>
              </div>
              <span class="muted small"
                >{{ stamp.value }} / {{ stamp.target }}</span
              >
            }
          </div>
        </li>
      }
    </ul>
    <p class="muted small">
      Stamps are worked out from the progress on this device.
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
    }
    .cover {
      display: grid;
      gap: 12px;
      padding: clamp(20px, 4vw, 32px);
      border-radius: 18px;
      background:
        radial-gradient(
          circle at 85% 20%,
          rgb(246 196 69 / 16%),
          transparent 45%
        ),
        var(--board);
      color: var(--board-text);
      box-shadow: var(--shadow-lg);
    }
    .cover-top {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-family: var(--f-board);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--board-dim);
      font-size: 13px;
    }
    .cover-title {
      font-family: var(--f-board);
      font-size: clamp(40px, 8vw, 64px);
      font-weight: 700;
      letter-spacing: 0.2em;
      line-height: 1;
      color: var(--board-fg);
    }
    dl {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 32px;
      margin: 0;
    }
    dt {
      font-family: var(--f-board);
      font-size: 12px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--board-dim);
    }
    dd {
      margin: 0;
      font-weight: 700;
      font-size: 17px;
    }
    .next {
      color: var(--board-dim);
    }
    .next b {
      color: var(--board-fg);
    }
    .stamps {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .page {
      display: grid;
      grid-template-columns: auto 1fr;
      align-items: center;
      gap: 16px;
      padding: 16px;
    }
    .stamp {
      --size: 96px;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 1px;
      width: var(--size);
      height: var(--size);
      border: 2px dashed var(--line);
      border-radius: 50%;
      color: var(--muted);
      text-align: center;
      opacity: 0.55;
    }
    .earned .stamp {
      border: 4px double var(--ink);
      color: var(--ink);
      opacity: 1;
      transform: rotate(var(--tilt));
      animation: thump 0.4s ease-out;
    }
    @keyframes thump {
      from {
        transform: rotate(var(--tilt)) scale(1.3);
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .earned .stamp {
        animation: none;
      }
    }
    .code {
      font-family: var(--f-board);
      font-size: 26px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.04em;
    }
    .city {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .date {
      font-family: var(--f-board);
      font-size: 11px;
    }
    .about {
      display: grid;
      gap: 4px;
      justify-items: start;
    }
    .about h2 {
      font-size: 17px;
    }
    .bn {
      font-family: var(--f-bn-text);
      color: var(--muted);
    }
    .goal {
      font-size: 14px;
    }
    .meter {
      width: 100%;
      height: 6px;
      border-radius: 999px;
      background: var(--surface-2);
      overflow: hidden;
    }
    .meter span {
      display: block;
      height: 100%;
      background: var(--accent);
    }
    .small {
      font-size: 13px;
    }
  `,
})
export class PassportPage {
  protected readonly passport = inject(Passport);
  protected readonly user = inject(AuthService).user;
  protected readonly level = inject(CurrentLevel).code;

  private static readonly INKS = [
    'var(--accent)',
    'var(--der)',
    'var(--das)',
    'var(--gold)',
  ];

  /** Each stamp sits at its own slight angle, like real passport stamps. */
  protected tilt(index: number): string {
    return `${((index * 37) % 25) - 12}deg`;
  }

  protected ink(index: number): string {
    return PassportPage.INKS[index % PassportPage.INKS.length];
  }
}
