import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PublicLayout } from './public-layout';

describe('PublicLayout', () => {
  it('shows only the brand and the account buttons at the top', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PublicLayout);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('header')?.textContent).toContain('Deutsch-Shikhi');
    expect(el.querySelector('header nav')).toBeNull();
    const buttons = Array.from(el.querySelectorAll('header .actions a')).map(
      (a) => a.textContent?.trim(),
    );
    expect(buttons).toEqual(['Log in', 'Start free']);
    expect(el.querySelector('footer')?.textContent).toContain(
      'Certificates come from',
    );
  });
});
