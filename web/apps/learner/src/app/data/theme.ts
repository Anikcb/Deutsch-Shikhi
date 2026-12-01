import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** localStorage key; index.html reads the same key before the app starts. */
export const THEME_KEY = 'ds-theme';

/** Browser bar colour for each theme (matches --bg). */
const BAR: Record<Theme, string> = { dark: '#0f0f0c', light: '#f5f0e6' };

/**
 * Light or dark theme. Follows the device setting until the learner picks one,
 * then remembers the choice on this device. The choice is applied as
 * data-theme on <html>, which styles.scss reads.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly media =
    this.browser && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: light)')
      : null;

  /** The theme on screen now. */
  readonly theme = signal<Theme>(this.stored() ?? this.system());

  constructor() {
    // Without a saved choice, follow the device when it switches (e.g. at sunset).
    this.media?.addEventListener('change', () => {
      if (!this.stored()) this.theme.set(this.system());
      this.applyBar();
    });
    this.applyBar();
  }

  toggle(): void {
    this.set(this.theme() === 'dark' ? 'light' : 'dark');
  }

  set(theme: Theme): void {
    this.theme.set(theme);
    this.doc.documentElement.dataset['theme'] = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage blocked (private mode): the choice lasts for this visit only.
    }
    this.applyBar();
  }

  private stored(): Theme | null {
    if (!this.browser) return null;
    try {
      const value = localStorage.getItem(THEME_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  private system(): Theme {
    return this.media?.matches ? 'light' : 'dark';
  }

  private applyBar(): void {
    this.doc
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', BAR[this.theme()]);
  }
}
