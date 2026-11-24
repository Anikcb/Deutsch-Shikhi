import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { appRoutes } from './app.routes';

describe('appRoutes', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
  });

  it.each([
    ['/review', '/levels/A1/flashcards'],
    ['/vocabulary', '/levels/A1/vocabulary'],
    ['/articles', '/levels/A1/articles'],
    ['/grammar', '/levels/A1/grammar'],
    ['/tests', '/levels/A1/tests'],
  ])('sends the old link %s into the first level: %s', async (from, to) => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(from);

    expect(router.url).toBe(to);
  });

  it('sends old links into the level the learner was last in', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/levels/A2');
    await router.navigateByUrl('/review');

    expect(router.url).toBe('/levels/A2/flashcards');
  });

  it('gives every level its own listening section', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/levels/B2/listening');

    expect(router.url).toBe('/levels/B2/listening');
  });
});
