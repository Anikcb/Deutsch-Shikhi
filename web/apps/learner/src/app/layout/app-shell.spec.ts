import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AppShell } from './app-shell';

describe('AppShell', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [provideRouter([])] }),
  );

  it('marks unfinished sections as coming soon', async () => {
    const fixture = TestBed.createComponent(AppShell);
    await fixture.whenStable();
    const links = Array.from(
      (
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLAnchorElement>('a.nav'),
    );
    const grammar = links.find((a) => a.getAttribute('href') === '/grammar');
    const review = links.find((a) => a.getAttribute('href') === '/review');

    expect(grammar?.textContent).toContain('Soon');
    expect(review?.textContent).not.toContain('Soon');
  });

  it('highlights Vocabulary, not Levels, on a word list page', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'levels/:code/vocabulary', component: AppShell },
        ]),
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/levels/A1/vocabulary');
    const fixture = TestBed.createComponent(AppShell);
    await fixture.whenStable();
    const current = (fixture.nativeElement as HTMLElement).querySelector(
      'a.nav[aria-current="page"]',
    );

    expect(current?.getAttribute('href')).toBe('/vocabulary');
  });

  it('opens the vocabulary list filtered by the top search', async () => {
    const fixture = TestBed.createComponent(AppShell);
    await fixture.whenStable();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('#top-search');
    if (!input) throw new Error('search box missing');

    input.value = ' Haus ';
    el.querySelector('form')?.dispatchEvent(new Event('submit'));

    expect(navigate).toHaveBeenCalledWith(['/vocabulary'], {
      queryParams: { q: 'Haus' },
    });
  });
});
