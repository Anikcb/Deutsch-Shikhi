import { TestBed } from '@angular/core/testing';
import { THEME_KEY, ThemeService } from './theme';

describe('ThemeService', () => {
  afterEach(() => {
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset['theme'];
  });

  it('starts with the theme saved on this device', () => {
    localStorage.setItem(THEME_KEY, 'light');

    expect(TestBed.inject(ThemeService).theme()).toBe('light');
  });

  it('switches theme, marks <html> and remembers the choice', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    const theme = TestBed.inject(ThemeService);

    theme.toggle();

    expect(theme.theme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');

    theme.toggle();

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });
});
