import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeService } from '../data/theme';

/** Round button that switches between the light and dark theme. */
@Component({
  selector: 'ds-theme-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="toggle"
      [attr.aria-label]="
        theme.theme() === 'dark'
          ? 'Switch to light mode'
          : 'Switch to dark mode'
      "
      [title]="
        theme.theme() === 'dark'
          ? 'Light mode · লাইট মোড'
          : 'Dark mode · ডার্ক মোড'
      "
      (click)="theme.toggle()"
    >
      @if (theme.theme() === 'dark') {
        <!-- Sun: what you get when you press it -->
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" />
          <path
            d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"
          />
        </svg>
      } @else {
        <!-- Moon -->
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        </svg>
      }
    </button>
  `,
  styles: `
    .toggle {
      display: grid;
      place-items: center;
      width: 38px;
      height: 38px;
      padding: 0;
      border: 1px solid var(--line-strong);
      border-radius: 50%;
      background: transparent;
      color: var(--fg);
      cursor: pointer;
      transition:
        color 0.15s ease,
        border-color 0.15s ease;
    }
    .toggle:hover {
      color: var(--accent);
      border-color: var(--accent);
    }
    svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class ThemeToggle {
  protected readonly theme = inject(ThemeService);
}
