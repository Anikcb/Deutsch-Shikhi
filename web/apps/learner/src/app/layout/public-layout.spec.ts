import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PublicLayout } from './public-layout';

describe('PublicLayout', () => {
  it('shows the brand, main links and the sign-up call to action', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PublicLayout);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('header')?.textContent).toContain('Deutsch-Shikhi');
    const hrefs = Array.from(el.querySelectorAll('header a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/levels',
        '/levels/A1/vocabulary',
        '/review',
        '/join',
      ]),
    );
    expect(el.querySelector('footer')?.textContent).toContain(
      'Certificates come from',
    );
  });
});
