import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Logo } from '../shared/logo';
import { ThemeToggle } from '../shared/theme-toggle';

/** Dark header, page content and footer for the public website. */
@Component({
  selector: 'ds-public-layout',
  imports: [RouterOutlet, RouterLink, Logo, ThemeToggle],
  templateUrl: './public-layout.html',
  styleUrl: './public-layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicLayout {
  protected readonly year = new Date().getFullYear();
  protected readonly user = inject(AuthService).user;
}
