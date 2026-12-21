import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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
import { CurrentLevel } from '../data/current-level';
import { Mistakes } from '../data/mistakes';
import { Passport } from '../data/passport';
import { LevelCode, findLevel } from '../data/levels';
import { SECTIONS } from '../data/sections';
import { Icon, IconName } from '../shared/icon';
import { Logo } from '../shared/logo';
import { ThemeToggle } from '../shared/theme-toggle';

interface NavItem {
  label: string;
  path: string;
  icon: IconName;
  soon?: boolean;
  /** Shown indented under the item before it (e.g. flashcards under Vocabulary). */
  sub?: boolean;
  /** Shows how many mistakes are waiting. */
  countsMistakes?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

/** The sidebar: the current level's sections between the pages that belong to no level. */
export function navGroups(code: LevelCode): NavGroup[] {
  const level = findLevel(code);
  const base = `/levels/${code}`;
  const sections: NavItem[] = [
    { label: 'Overview', path: base, icon: 'map' },
    {
      label: 'Mistakes',
      path: `${base}/mistakes`,
      icon: 'notebook',
      countsMistakes: true,
    },
  ];
  for (const s of SECTIONS) {
    sections.push({
      label: s.title,
      path: `${base}/${s.id}`,
      icon: s.icon,
      soon:
        !!s.comingSoon ||
        (s.id === 'speaking' && !level?.hasSpeaking) ||
        (s.id === 'tests' && !level?.hasTests),
    });
    if (s.id === 'vocabulary') {
      sections.push(
        {
          label: 'Flashcards',
          path: `${base}/flashcards`,
          icon: 'repeat',
          sub: true,
        },
        {
          label: 'der · die · das',
          path: `${base}/articles`,
          icon: 'tag',
          sub: true,
        },
      );
    }
    if (s.id === 'listening') {
      sections.push({
        label: 'Dictation',
        path: `${base}/dictation`,
        icon: 'pencil',
        sub: true,
      });
    }
  }
  return [
    {
      title: 'Learn',
      items: [
        { label: 'Dashboard', path: '/dashboard', icon: 'home' },
        { label: 'All levels', path: '/levels', icon: 'globe' },
        { label: 'Reisepass', path: '/passport', icon: 'star' },
      ],
    },
    { title: `Level ${code} · ${level?.de ?? ''}`, items: sections },
    {
      title: 'Exams',
      items: [{ label: 'Exam preparation', path: '/exams', icon: 'award' }],
    },
  ];
}

/** Sidebar and top bar around the learning screens. */
@Component({
  selector: 'ds-app-shell',
  imports: [RouterOutlet, RouterLink, Icon, Logo, ThemeToggle],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  private readonly router = inject(Router);
  private readonly level = inject(CurrentLevel);
  protected readonly groups = computed(() => navGroups(this.level.code()));
  private readonly auth = inject(AuthService);
  protected readonly user = this.auth.user;
  protected readonly passport = inject(Passport);
  private readonly mistakes = inject(Mistakes);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /**
   * The nav item for the current page: an exact match, or else the deepest item the page sits
   * under (a grammar lesson highlights Grammar). A level that is not the current one has none.
   */
  protected readonly activePath = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    const items = this.groups().flatMap((g) => g.items);
    if (items.some((i) => i.path === path)) return path;
    const parents = items
      .filter((i) => path.startsWith(i.path + '/'))
      .sort((a, b) => b.path.length - a.path.length);
    return parents[0]?.path ?? null;
  });

  /** Counted again on every page change, because time passes too. */
  protected readonly mistakesDue = computed(() => {
    this.url();
    return this.mistakes.due(this.level.code()).length;
  });

  constructor() {
    // A new stamp is shown for a few seconds, then put away.
    effect((onCleanup) => {
      if (!this.passport.latest()) return;
      const timer = setTimeout(() => this.passport.dismiss(), 7000);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected logout(): void {
    this.auth.logout().subscribe();
  }

  /** Enter in the top search opens the current level's word list filtered by the query. */
  protected search(event: Event, value: string): void {
    event.preventDefault();
    void this.router.navigate(['/levels', this.level.code(), 'vocabulary'], {
      queryParams: { q: value.trim() || null },
    });
  }
}
