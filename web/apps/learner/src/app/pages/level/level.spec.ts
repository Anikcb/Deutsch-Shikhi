import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LevelPage } from './level';

describe('LevelPage', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'levels/:code', component: LevelPage }],
          withComponentInputBinding(),
        ),
      ],
    }),
  );

  it('shows the level, its eight sections and links to its neighbours', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/levels/b1', LevelPage);
    const el = harness.routeNativeElement as HTMLElement;

    expect(el.querySelector('h1')?.textContent).toContain('B1 · Mittelstufe');
    const tiles = Array.from(el.querySelectorAll('.section-tile')).map((a) =>
      a.getAttribute('href'),
    );
    expect(tiles).toEqual([
      '/levels/B1/vocabulary',
      '/levels/B1/grammar',
      '/levels/B1/reading',
      '/levels/B1/listening',
      '/levels/B1/writing',
      '/levels/B1/speaking',
      '/levels/B1/tutorials',
      '/levels/B1/tests',
    ]);
    const pager = Array.from(el.querySelectorAll('.pager a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(pager).toEqual(['/levels/A2', '/levels/B2']);
  });

  it('links the vocabulary tile to the word list where one is published', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/levels/A2', LevelPage);
    const a2Tile = (harness.routeNativeElement as HTMLElement).querySelector(
      '.section-tile',
    );
    expect(a2Tile?.getAttribute('href')).toBe('/levels/A2/vocabulary');
    expect(a2Tile?.textContent).toContain('Available now');

    await harness.navigateByUrl('/levels/C1', LevelPage);
    const c1Tile = (harness.routeNativeElement as HTMLElement).querySelector(
      '.section-tile',
    );
    expect(c1Tile?.textContent).toContain('Coming soon');
  });

  it('shows B1 reading as available before B1 has grammar and listening', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/levels/B1', LevelPage);
    const tiles = Array.from(
      (harness.routeNativeElement as HTMLElement).querySelectorAll('.section-tile'),
    );
    const tile = (path: string) =>
      tiles.find((t) => t.getAttribute('href') === path)?.textContent ?? '';

    expect(tile('/levels/B1/reading')).toContain('Available now');
    expect(tile('/levels/B1/grammar')).toContain('Coming soon');
  });

  it('shows writing as available where there are writing tasks (A1 and A2)', async () => {
    const harness = await RouterTestingHarness.create();
    const writingTile = () =>
      Array.from(
        (harness.routeNativeElement as HTMLElement).querySelectorAll('.section-tile'),
      ).find((t) => t.getAttribute('href')?.endsWith('/writing'))?.textContent ?? '';

    await harness.navigateByUrl('/levels/A2', LevelPage);
    expect(writingTile()).toContain('Available now');

    await harness.navigateByUrl('/levels/B1', LevelPage);
    expect(writingTile()).toContain('Coming soon');
  });

  it('shows mock exams as available where a level has one (A1)', async () => {
    const harness = await RouterTestingHarness.create();
    const examTile = () =>
      Array.from(
        (harness.routeNativeElement as HTMLElement).querySelectorAll('.section-tile'),
      ).find((t) => t.getAttribute('href')?.endsWith('/tests'))?.textContent ?? '';

    await harness.navigateByUrl('/levels/A1', LevelPage);
    expect(examTile()).toContain('Available now');

    await harness.navigateByUrl('/levels/A2', LevelPage);
    expect(examTile()).toContain('Coming soon');
  });

  it('shows speaking as available where a level has tasks (A1)', async () => {
    const harness = await RouterTestingHarness.create();
    const tile = () =>
      (harness.routeNativeElement as HTMLElement).querySelector(
        '.section-tile[href$="/speaking"]',
      )?.textContent ?? '';

    await harness.navigateByUrl('/levels/A1', LevelPage);
    expect(tile()).toContain('Available now');

    await harness.navigateByUrl('/levels/A2', LevelPage);
    expect(tile()).toContain('Coming soon');
  });

  it('shows a not-found message for an unknown level', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/levels/X9', LevelPage);

    expect((harness.routeNativeElement as HTMLElement).textContent).toContain(
      'Level not found',
    );
  });
});
