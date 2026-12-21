import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Home } from './home';
import { boardCells } from './departure-board';

type LevelsReply = { code: string; entries: number }[] | 'offline';

/** Creates the home page and answers its word-count request to the Content service. */
async function createHome(levels: LevelsReply = [{ code: 'A1', entries: 10 }]) {
  const fixture = TestBed.createComponent(Home);
  TestBed.tick();
  const request = TestBed.inject(HttpTestingController).expectOne(
    '/api/content/levels',
  );
  if (levels === 'offline') {
    request.flush(null, { status: 503, statusText: 'Service Unavailable' });
  } else {
    request.flush(levels);
  }
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('Home', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }),
  );

  it('shows the live word count from the Content service', async () => {
    const { el } = await createHome([
      { code: 'A1', entries: 1259 },
      { code: 'A2', entries: 1102 },
    ]);

    expect(el.querySelector('.word-count')?.textContent).toMatch(
      /2,361\s+A1 \+ A2 words live/,
    );
    expect(el.querySelector('.hero-cta')?.textContent).toContain(
      'Browse 2,361 words',
    );
  });

  it('shows no word count when the Content service is unreachable', async () => {
    const { el } = await createHome('offline');

    expect(el.querySelector('.word-count')?.textContent?.trim()).toMatch(
      /^A1 \+ A2 words live$/,
    );
    expect(el.querySelector('.hero-cta')?.textContent).toContain(
      'Browse the words',
    );
  });

  it('lists the six levels on the departure board, linking to their pages', async () => {
    const { el } = await createHome();
    const stops = Array.from(
      el.querySelectorAll('ds-departure-board a.dest'),
    ).map((a) => a.getAttribute('href'));

    expect(stops).toEqual([
      '/levels/A1',
      '/levels/A2',
      '/levels/B1',
      '/levels/B2',
      '/levels/C1',
      '/levels/C2',
    ]);
  });

  it('lists all eight parts of a level, reading and writing included', async () => {
    const { el } = await createHome();
    const parts = Array.from(el.querySelectorAll('a.part')).map((a) =>
      a.getAttribute('href'),
    );

    expect(parts).toEqual([
      '/levels/A1/vocabulary',
      '/levels/A1/grammar',
      '/levels/A1/reading',
      '/levels/A1/listening',
      '/levels/A1/writing',
      '/levels/A1/speaking',
      '/levels/A1/tutorials',
      '/levels/A1/tests',
    ]);
  });

  it('explains the article rule after a guess in the teaser', async () => {
    const { fixture, el } = await createHome();
    const die = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.try-card .art-btn'),
    ).find((b) => b.textContent?.trim() === 'die');
    if (!die) throw new Error('die button missing');

    die.click();
    await fixture.whenStable();

    expect(el.querySelector('.try-tip')?.textContent).toContain('Richtig!');
    expect(el.querySelector('.try-tip')?.textContent).toContain('-ung');
  });
});

describe('boardCells', () => {
  it('centres a word across the board', () => {
    expect(boardCells('DER ZUG', 11).join('')).toBe('  DER ZUG  ');
  });
});
