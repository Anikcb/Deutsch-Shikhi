import { TestBed } from '@angular/core/testing';
import { THEME_KEY } from '../data/theme';
import { ThemeToggle } from './theme-toggle';

describe('ThemeToggle', () => {
  afterEach(() => {
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset['theme'];
  });

  it('names the theme it switches to and switches on click', async () => {
    localStorage.setItem(THEME_KEY, 'dark');
    const fixture = TestBed.createComponent(ThemeToggle);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );
    if (!button) throw new Error('toggle button missing');

    expect(button.getAttribute('aria-label')).toBe('Switch to light mode');

    button.click();
    await fixture.whenStable();

    expect(button.getAttribute('aria-label')).toBe('Switch to dark mode');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });
});
