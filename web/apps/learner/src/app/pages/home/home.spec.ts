import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Home } from './home';
import { boardCells } from './departure-board';

describe('Home', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [provideRouter([])] }),
  );

  it('draws the six levels as stops linking to their pages', async () => {
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const stops = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'ds-route-line a.stop',
      ),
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

  it('explains the article rule after a guess in the teaser', async () => {
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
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
