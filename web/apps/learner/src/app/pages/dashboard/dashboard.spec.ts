import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, AuthStatus, UserProfile } from '@deutsch-shikhi/shared/api';
import { AccountSync } from '../../data/account-sync';
import { DashboardData, DashboardPage } from './dashboard';

const DATA: DashboardData = {
  cardsStudied: 40,
  dueNow: 7,
  dueToday: 12,
  learned: 25,
  reviewsToday: 15,
  streakDays: 3,
  lastSevenDays: [
    { date: '2026-11-11', reviews: 0 },
    { date: '2026-11-12', reviews: 4 },
    { date: '2026-11-13', reviews: 0 },
    { date: '2026-11-14', reviews: 10 },
    { date: '2026-11-15', reviews: 20 },
    { date: '2026-11-16', reviews: 8 },
    { date: '2026-11-17', reviews: 15 },
  ],
  levels: [{ level: 'A1', studied: 40, learned: 25 }],
};

describe('DashboardPage', () => {
  const user = signal<UserProfile | null>(null);
  const signedOutStatus = signal<AuthStatus>('signed-out');
  const status = computed<AuthStatus>(() =>
    user() ? 'signed-in' : signedOutStatus(),
  );
  let http: HttpTestingController;

  beforeEach(() => {
    user.set(null);
    signedOutStatus.set('signed-out');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user, status } },
        {
          provide: AccountSync,
          useValue: { ready: computed(() => status() !== 'unknown') },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function levels() {
    http.expectOne('/api/content/levels').flush([
      { code: 'A1', entries: 200, topics: [] },
      { code: 'A2', entries: 100, topics: [] },
    ]);
  }

  it('asks signed-out visitors to log in', async () => {
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    levels();
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.prompt h2')?.textContent).toContain('Log in');
    http.expectNone((r) => r.url.startsWith('/api/learning/dashboard'));
  });

  it('does not ask to log in while the account server cannot be reached', async () => {
    signedOutStatus.set('unreachable');
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    levels();
    await fixture.whenStable();

    const heading = (fixture.nativeElement as HTMLElement).querySelector(
      '.prompt h2',
    );
    expect(heading?.textContent).toContain('could not be reached');
  });

  it('still shows the numbers and week when the word lists cannot be loaded', async () => {
    user.set({ id: 'u1', displayName: 'Rahim' } as UserProfile);
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    http
      .expectOne('/api/content/levels')
      .flush(null, { status: 503, statusText: 'Unavailable' });
    http
      .expectOne('/api/learning/progress')
      .flush(null, { status: 503, statusText: 'Unavailable' });
    http
      .expectOne((r) => r.url.startsWith('/api/learning/dashboard'))
      .flush(DATA);
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.chart .col').length).toBe(7);
    expect(root.textContent).toContain('The levels could not be loaded');
  });

  it("shows the learner's numbers, week and levels", async () => {
    user.set({ id: 'u1', displayName: 'Rahim Uddin' } as UserProfile);
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    levels();
    const request = http.expectOne((r) => r.url.startsWith('/api/learning/dashboard'));
    expect(request.request.urlWithParams).toMatch(/utcOffsetMinutes=-?\d+/);
    request.flush(DATA);
    // Signing in also syncs the review progress; afterwards the page reloads its numbers.
    http.expectOne('/api/learning/progress').flush([]);
    await vi.waitFor(() => {
      TestBed.tick();
      http.expectOne((r) => r.url.startsWith('/api/learning/dashboard')).flush(DATA);
    });
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('h1')?.textContent).toContain('Rahim');
    const tiles = Array.from(root.querySelectorAll('.tile strong')).map((t) => t.textContent?.trim());
    expect(tiles).toEqual(['7', '15', '3', '25']);
    expect(root.querySelectorAll('.chart .col').length).toBe(7);
    const levelText = Array.from(root.querySelectorAll('.levels li')).map(
      (l) =>
        `${l.querySelector('a')?.textContent?.trim()}: ${l
          .querySelector('.muted')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim()}`,
    );
    expect(levelText).toEqual(['A1: 40 / 200 · 25 learned', 'A2: 0 / 100 · 0 learned']);
  });
});
