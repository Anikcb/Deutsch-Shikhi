import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrentLevel } from '../../data/current-level';
import { Icon, IconName } from '../../shared/icon';

interface Provider {
  name: string;
  text: string;
}

interface Part {
  name: string;
  nameBn: string;
  icon: IconName;
  text: string;
}

const PROVIDERS: readonly Provider[] = [
  {
    name: 'Goethe-Institut',
    text: 'Germany’s cultural institute. Its exams from A1 to C2 are widely accepted for visas, study and work.',
  },
  {
    name: 'telc',
    text: 'A non-profit test provider from Frankfurt, with general, job-oriented and university exams from A1 to C2.',
  },
  {
    name: 'ÖSD',
    text: 'The Austrian German Language Diploma, recognised in Germany, Austria and Switzerland.',
  },
];

const PARTS: readonly Part[] = [
  {
    name: 'Lesen',
    nameBn: 'পড়া',
    icon: 'book',
    text: 'Reading tasks, graded instantly with explanations.',
  },
  {
    name: 'Hören',
    nameBn: 'শোনা',
    icon: 'play',
    text: 'Listening tasks with exam-style audio, graded instantly.',
  },
  {
    name: 'Schreiben',
    nameBn: 'লেখা',
    icon: 'cards',
    text: 'Letters and essays, reviewed by a teacher with a rubric.',
  },
  {
    name: 'Sprechen',
    nameBn: 'বলা',
    icon: 'users',
    text: 'Speaking cards: record your answers on your device and compare them with a model answer.',
  },
];

@Component({
  selector: 'ds-exams',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-head">
      <div>
        <h1>Exam preparation</h1>
        <p class="bn-display">পরীক্ষার প্রস্তুতি · Goethe, telc ও ÖSD</p>
      </div>
      <a [routerLink]="['/levels', level(), 'tests']" class="btn btn-accent"
        >{{ level() }} mock exams</a
      >
    </div>
    <p class="note">
      Deutsch-Shikhi prepares you for these exams but does not issue
      certificates. You take the official exam at a Goethe-Institut, telc or ÖSD
      test centre.
    </p>

    <section class="board-band">
      <span class="eyebrow gold">Exam providers</span>
      <div class="providers">
        @for (p of providers; track p.name) {
          <div class="provider">
            <h2>{{ p.name }}</h2>
            <p>{{ p.text }}</p>
          </div>
        }
      </div>
    </section>

    <h2 class="block-title">Four parts of every exam</h2>
    <div class="parts">
      @for (part of parts; track part.name) {
        <div class="card panel part">
          <span class="part-icon"><ds-icon [name]="part.icon" /></span>
          <h3>
            {{ part.name }}
            <span lang="bn" class="muted">· {{ part.nameBn }}</span>
          </h3>
          <p class="muted">{{ part.text }}</p>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: 24px;
    }
    .note {
      max-width: 46em;
      margin-top: -8px;
      color: var(--muted);
    }
    .board-band {
      display: grid;
      gap: 18px;
      padding: 26px;
      border-radius: 20px;
      background: var(--board);
      color: var(--board-text);
    }
    .gold {
      color: var(--board-fg);
    }
    .providers {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    .provider {
      padding: 20px;
      border-radius: var(--r);
      border: 1px solid var(--board-line);
      background: var(--board-2);
    }
    .provider h2 {
      font-family: var(--f-board);
      font-size: 22px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--board-fg);
    }
    .provider p {
      margin-top: 8px;
      color: var(--board-dim);
    }
    .block-title {
      font-size: 24px;
    }
    .parts {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
    }
    @media (max-width: 1100px) {
      .parts {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 760px) {
      .providers,
      .parts {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .part {
      display: grid;
      gap: 8px;
      align-content: start;
    }
    .part-icon {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: 12px;
      background: var(--surface-2);
      color: var(--brand);
    }
    .part h3 {
      font-size: 19px;
    }
  `,
})
export class Exams {
  /** Mock exams live inside each level; this opens the level the learner was last in. */
  protected readonly level = inject(CurrentLevel).code;
  protected readonly providers = PROVIDERS;
  protected readonly parts = PARTS;
}
