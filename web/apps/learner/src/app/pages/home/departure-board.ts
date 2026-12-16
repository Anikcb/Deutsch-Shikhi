import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LEVELS } from '../../data/levels';

/** German word, Bengali meaning, English gloss. */
export const FLAP_WORDS: readonly [string, string, string][] = [
  ['DAS HAUS', 'বাড়ি', 'house'],
  ['DIE ARBEIT', 'কাজ, চাকরি', 'work'],
  ['DER ZUG', 'ট্রেন', 'train'],
  ['GUTEN TAG', 'শুভ দিন', 'good day'],
  ['DIE FAMILIE', 'পরিবার', 'family'],
  ['WILLKOMMEN', 'স্বাগতম', 'welcome'],
];

const CELLS = 11;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ';

/** Pads a word into the board's cells, centred. */
export function boardCells(word: string, cells = CELLS): string[] {
  const left = Math.max(0, Math.floor((cells - word.length) / 2));
  return (' '.repeat(left) + word).padEnd(cells, ' ').slice(0, cells).split('');
}

const STATUS: Record<string, { text: string; cls: string }> = {
  A1: { text: 'Boarding', cls: 'st-board' },
  A2: { text: 'On time', cls: 'st-ok' },
  B1: { text: 'Gate soon', cls: 'st-soon' },
};

/** Split-flap board cycling German words, with the levels as departures. */
@Component({
  selector: 'ds-departure-board',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './departure-board.html',
  styleUrl: './departure-board.scss',
})
export class DepartureBoard {
  protected readonly cells = signal(boardCells(FLAP_WORDS[0][0]));
  protected readonly meaning = signal(FLAP_WORDS[0][1]);
  protected readonly english = signal(FLAP_WORDS[0][2]);
  protected readonly rows = LEVELS.map((l) => ({
    code: l.code,
    de: l.de.toUpperCase(),
    bn: l.nameBn,
    status: STATUS[l.code]?.text ?? 'Scheduled',
    cls: STATUS[l.code]?.cls ?? 'st-soon',
  }));

  private readonly flaps = viewChildren<ElementRef<HTMLElement>>('flap');
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const reduce = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      const timeouts: ReturnType<typeof setTimeout>[] = [];
      let index = 0;

      const showNext = () => {
        index = (index + 1) % FLAP_WORDS.length;
        const [de, bn, en] = FLAP_WORDS[index];
        const target = boardCells(de);
        if (reduce) {
          this.cells.set(target);
          this.meaning.set(bn);
          this.english.set(en);
          return;
        }
        // The meaning changes once the last flap has settled on its letter.
        let settled = 0;
        target.forEach((letter, i) => {
          const spins = 3 + (i % 4);
          settled = Math.max(settled, i * 35 + spins * 70);
          for (let n = 0; n <= spins; n++) {
            timeouts.push(
              setTimeout(
                () => {
                  const shown =
                    n === spins || letter === ' '
                      ? letter
                      : LETTERS[(Math.random() * LETTERS.length) | 0];
                  this.cells.update((cells) =>
                    cells.map((c, j) => (j === i ? shown : c)),
                  );
                  this.flaps()[i]?.nativeElement.animate(
                    [
                      { transform: 'scaleY(1)' },
                      { transform: 'scaleY(.55)', filter: 'brightness(1.5)' },
                      { transform: 'scaleY(1)' },
                    ],
                    { duration: 90 },
                  );
                },
                i * 35 + n * 70,
              ),
            );
          }
        });
        timeouts.push(
          setTimeout(() => {
            this.meaning.set(bn);
            this.english.set(en);
          }, settled + 90),
        );
      };

      const interval = setInterval(showNext, 3400);
      this.destroyRef.onDestroy(() => {
        clearInterval(interval);
        timeouts.forEach(clearTimeout);
      });
    });
  }
}
