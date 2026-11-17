import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { Icon, IconName } from '../shared/icon';
import { Logo } from '../shared/logo';

interface NavItem {
  label: string;
  path: string;
  icon: IconName;
  soon?: boolean;
}

const GROUPS: readonly { title: string; items: NavItem[] }[] = [
  {
    title: 'Learn',
    items: [
      { label: 'Dashboard', path: '/dashboard', icon: 'home' },
      { label: 'Levels', path: '/levels', icon: 'map' },
      { label: 'Vocabulary', path: '/vocabulary', icon: 'cards' },
      { label: 'Grammar', path: '/grammar', icon: 'book', soon: true },
      { label: 'Tutorials', path: '/tutorials', icon: 'play', soon: true },
    ],
  },
  {
    title: 'Practise',
    items: [
      { label: 'Review', path: '/review', icon: 'repeat' },
      { label: 'der · die · das', path: '/articles', icon: 'tag' },
    ],
  },
  {
    title: 'Exams',
    items: [
      { label: 'Mock exams', path: '/tests', icon: 'clock', soon: true },
      { label: 'Exam preparation', path: '/exams', icon: 'award' },
    ],
  },
];

/** Sidebar and top bar around the learning screens. */
@Component({
  selector: 'ds-app-shell',
  imports: [RouterOutlet, RouterLink, Icon, Logo],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  protected readonly groups = GROUPS;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  protected readonly user = this.auth.user;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** The nav item for the current page; word lists live under /levels but belong to Vocabulary. */
  protected readonly activePath = computed(() => {
    const path = this.url().split('?')[0];
    if (path.endsWith('/vocabulary')) return '/vocabulary';
    if (path.startsWith('/levels')) return '/levels';
    return '/' + (path.split('/')[1] ?? '');
  });

  protected logout(): void {
    this.auth.logout().subscribe();
  }

  /** Enter in the top search opens the vocabulary list filtered by the query. */
  protected search(event: Event, value: string): void {
    event.preventDefault();
    void this.router.navigate(['/vocabulary'], {
      queryParams: { q: value.trim() || null },
    });
  }
}
