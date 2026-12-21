import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { LevelCode, findLevel } from './levels';

const STORAGE_KEY = 'ds.level.v1';
const LEVEL_PATH = /^\/levels\/([^/?#]+)/;

/** The level named in a path such as /levels/A2/flashcards, if it is a known level. */
export function levelInPath(url: string): LevelCode | undefined {
  return findLevel(LEVEL_PATH.exec(url)?.[1])?.code;
}

/**
 * The level the learner is working in. Every level is its own space (/levels/A2/…); this
 * follows the URL and is remembered on this device, so pages outside a level (dashboard,
 * old links such as /review) open the level the learner was last in.
 */
@Injectable({ providedIn: 'root' })
export class CurrentLevel {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly code = signal<LevelCode>(this.read());

  constructor() {
    const router = inject(Router);
    this.follow(router.url);
    router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.follow(e.urlAfterRedirects));
  }

  /** Switches to the level chosen at sign-up. */
  choose(level: string): void {
    const code = findLevel(level)?.code;
    if (code) this.remember(code);
  }

  /** Uses the account's start level on a device where no level has been opened yet. */
  startAt(level: string): void {
    if (!this.stored()) this.choose(level);
  }

  private follow(url: string): void {
    const code = levelInPath(url);
    if (code && code !== this.code()) this.remember(code);
  }

  private remember(code: LevelCode): void {
    this.code.set(code);
    if (!this.browser) return;
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Storage can be blocked; the level is then remembered for this visit only.
    }
  }

  private read(): LevelCode {
    return this.stored() ?? 'A1';
  }

  private stored(): LevelCode | undefined {
    if (!this.browser) return undefined;
    try {
      return findLevel(localStorage.getItem(STORAGE_KEY) ?? '')?.code;
    } catch {
      return undefined;
    }
  }
}
