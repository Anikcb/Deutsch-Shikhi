import {
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AuthService,
  AuthStatus,
  UserProfile,
} from '@deutsch-shikhi/shared/api';
import { defer, of, throwError } from 'rxjs';
import { AccountSync, SyncItem, SyncRequest } from './account-sync';
import { DailyPlan, PlanItem } from './daily-plan';
import { LessonProgress } from './lesson-progress';
import { Mistakes, NewMistake } from './mistakes';
import { ProgressSync } from './progress-sync';

const mistake = (prompt: string): NewMistake => ({
  source: 'grammar',
  level: 'A1',
  yours: 'bist',
  task: {
    type: 'fill',
    prompt,
    answers: ['bin'],
    explain: { en: '', bn: '' },
  },
});
const lesson = (slug: string): PlanItem => ({
  kind: 'grammar',
  key: `grammar:A1:${slug}`,
  target: 1,
  minutes: 10,
  slug,
  title: { en: slug, bn: slug },
});
const MINUTE = 60_000;

/** The rules of POST /api/learning/sync, in memory; one account per user id. */
class FakeServer {
  private readonly accounts = new Map<
    string,
    { version: number; items: Map<string, SyncItem> }
  >();
  readonly requests: SyncRequest[] = [];
  down = false;
  /** Runs once before the next request is handled, e.g. to let another device be faster. */
  before: (() => void) | null = null;

  handle(user: string, request: SyncRequest) {
    const before = this.before;
    this.before = null;
    before?.();
    const account = this.account(user);
    this.requests.push(request);
    if (request.changes.length) account.version++;
    for (const { kind, key, base, data } of request.changes) {
      const id = `${kind}|${key}`;
      if ((account.items.get(id)?.version ?? 0) === base)
        account.items.set(id, { kind, key, version: account.version, data });
    }
    const items = [...account.items.values()].filter(
      (i) => i.version > request.since,
    );
    return structuredClone({
      version: Math.max(request.since, ...items.map((i) => i.version)),
      items,
    });
  }

  account(user: string) {
    const account = this.accounts.get(user) ?? { version: 0, items: new Map() };
    this.accounts.set(user, account);
    return account;
  }
}

describe('AccountSync', () => {
  const user = signal<UserProfile | null>(null);
  const status = computed<AuthStatus>(() =>
    user() ? 'signed-in' : 'signed-out',
  );
  const rahim = { id: 'u1', displayName: 'Rahim' } as UserProfile;
  const nusrat = { id: 'u2', displayName: 'Nusrat' } as UserProfile;
  let server: FakeServer;
  let storage: Record<string, Record<string, string>>;
  let device: string;

  const sync = () => TestBed.inject(AccountSync);
  const mistakes = () => TestBed.inject(Mistakes);
  const lessons = () => TestBed.inject(LessonProgress);
  const plan = () => TestBed.inject(DailyPlan);
  const prompts = () =>
    mistakes()
      .ofLevel('A1')
      .map((m) => (m.task.type === 'fill' ? m.task.prompt : ''))
      .sort();

  const api: HttpInterceptorFn = (request) =>
    defer(() => {
      if (server.down)
        return throwError(() => new HttpErrorResponse({ status: 502 }));
      const id = user()?.id ?? '';
      const body = request.url.endsWith('/sync')
        ? server.handle(id, structuredClone(request.body as SyncRequest))
        : [];
      return of(new HttpResponse({ status: 200, body }));
    });

  /** Opens the app on a device, as after a page load, and waits for its first sync. */
  async function open(name: string, who: UserProfile | null = rahim) {
    storage[device] = { ...localStorage };
    TestBed.resetTestingModule();
    localStorage.clear();
    for (const [key, value] of Object.entries(storage[name] ?? {}))
      localStorage.setItem(key, value);
    device = name;
    user.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([api])),
        { provide: AuthService, useValue: { user, status } },
      ],
    });
    TestBed.inject(ProgressSync);
    sync();
    user.set(who);
    TestBed.tick();
    await vi.waitFor(() => expect(sync().ready()).toBe(true));
  }

  beforeEach(() => {
    localStorage.clear();
    server = new FakeServer();
    storage = {};
    device = 'none';
  });
  afterEach(() => vi.useRealTimers());

  it('brings mistakes, lesson results and the plan to another device', async () => {
    await open('phone');
    mistakes().add(mistake('Ich ___ da.'));
    lessons().record('grammar:A1:sein', 5, 6);
    plan().configure({ level: 'A1', minutes: 20, examDate: '2027-02-01' });
    plan().fix([lesson('sein')]);
    await sync().sync();

    await open('laptop');
    expect(prompts()).toEqual(['Ich ___ da.']);
    expect(lessons().get('grammar:A1:sein')).toMatchObject({ best: 5 });
    expect(plan().settings()?.examDate).toBe('2027-02-01');
    expect(plan().items()?.[0].slug).toBe('sein');
    expect(plan().done('grammar:A1:sein')).toBe(1);
  });

  it('sends changes by itself a moment later, and only those', async () => {
    await open('phone');
    mistakes().add(mistake('one'));
    await sync().sync();
    vi.useFakeTimers();
    mistakes().add(mistake('two'));
    TestBed.tick();
    server.requests.length = 0;
    await vi.advanceTimersByTimeAsync(5000);

    expect(server.requests).toHaveLength(1);
    expect(server.requests[0].changes.map((c) => c.key)).toEqual([
      expect.stringContaining('two'),
    ]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(server.requests).toHaveLength(1);
  });

  it('removes a fixed mistake everywhere, but not one answered wrong again since', async () => {
    await open('phone');
    mistakes().add(mistake('gone'), 1000);
    mistakes().add(mistake('again'), 1000);
    await sync().sync();
    await open('laptop');
    for (const m of mistakes().ofLevel('A1')) mistakes().remove(m.id, 2000);
    expect(prompts()).toEqual([]);

    // The phone was offline when "again" went wrong once more, later than the removal.
    await open('phone', null);
    storage['phone'] = { ...localStorage };
    await open('laptop');
    await sync().sync();
    server.down = true;
    await open('phone');
    mistakes().add(mistake('again'), 3000);
    server.down = false;
    await sync().sync();
    expect(prompts()).toEqual(['again']);

    await open('laptop');
    expect(prompts()).toEqual(['again']);
  });

  it('keeps the later answer to the same mistake', async () => {
    await open('phone');
    mistakes().add(mistake('m'), 1000);
    await sync().sync();
    await open('laptop');
    const [{ id }] = mistakes().ofLevel('A1');
    mistakes().answer(id, true, 'bin', 5000);
    await sync().sync();

    await open('phone');
    expect(mistakes().ofLevel('A1')[0].right).toBe(1);
  });

  it('merges when another device was faster, without losing either change', async () => {
    await open('phone');
    lessons().record('grammar:A1:sein', 3, 6);
    server.before = () => {
      server.handle('u1', {
        since: 0,
        changes: [
          {
            kind: 'lesson',
            key: 'grammar:A1:sein',
            base: 0,
            data: { best: 6, total: 6, completedAt: '2026-12-01T00:00:00Z' },
          },
        ],
      });
    };
    await sync().sync();

    const best = { best: 6, total: 6, completedAt: '2026-12-01T00:00:00Z' };
    expect(lessons().get('grammar:A1:sein')).toEqual(best);
    expect(
      server.account('u1').items.get('lesson|grammar:A1:sein')?.data,
    ).toEqual(best);
  });

  it('uploads a better score than the account has', async () => {
    await open('phone');
    lessons().record('grammar:A1:sein', 3, 6);
    await sync().sync();
    await open('laptop', null);
    lessons().record('grammar:A1:sein', 5, 6);
    user.set(rahim);
    TestBed.tick();
    await vi.waitFor(() => expect(sync().ready()).toBe(true));

    await open('phone');
    expect(lessons().get('grammar:A1:sein')?.best).toBe(5);
  });

  describe('the plan', () => {
    const settings = { level: 'A1' as const, minutes: 20, examDate: null };

    it("adds up today's work from every device", async () => {
      await open('phone');
      plan().configure(settings);
      for (let i = 0; i < 4; i++) plan().count('cards:A1');
      await sync().sync();
      await open('laptop');
      expect(plan().done('cards:A1')).toBe(4);
      for (let i = 0; i < 6; i++) plan().count('cards:A1');
      await sync().sync();

      await open('phone');
      expect(plan().done('cards:A1')).toBe(10);
      await open('laptop');
      expect(plan().done('cards:A1')).toBe(10);
    });

    it('takes the list that was made first today', async () => {
      const now = Date.now();
      await open('phone');
      plan().configure(settings, now - 10);
      await sync().sync();
      await open('laptop');
      storage['tablet'] = { ...localStorage };
      await open('phone');
      plan().fix([lesson('first')], now);
      await sync().sync();

      server.down = true;
      await open('tablet');
      plan().fix([lesson('second')], now + 1);
      server.down = false;
      await sync().sync();
      expect(plan().items()?.[0].slug).toBe('first');
    });

    it('takes the latest settings and the list that belongs to them', async () => {
      const now = Date.now();
      await open('phone');
      plan().configure(settings, now - 2 * MINUTE);
      plan().fix([lesson('short')], now - 2 * MINUTE);
      await sync().sync();
      await open('laptop');
      plan().configure({ ...settings, minutes: 60 }, now - MINUTE);
      plan().fix([lesson('long')], now - MINUTE);
      await sync().sync();

      await open('phone');
      expect(plan().settings()?.minutes).toBe(60);
      expect(plan().items()?.[0].slug).toBe('long');
      plan().configure(null);
      await sync().sync();
      await open('laptop');
      expect(plan().settings()).toBeNull();
    });

    it("does not replace the account's plan with one made before logging in", async () => {
      await open('phone');
      plan().configure(settings, 1000);
      await sync().sync();
      await open('laptop', null);
      plan().configure({ ...settings, minutes: 60 });
      user.set(rahim);
      TestBed.tick();
      await vi.waitFor(() => expect(sync().ready()).toBe(true));
      expect(plan().settings()?.minutes).toBe(20);
    });

    it('keeps one made before logging in when the account has none any more', async () => {
      await open('phone');
      plan().configure(settings, 1000);
      plan().configure(null, 2000);
      await sync().sync();
      await open('laptop', null);
      plan().configure({ ...settings, minutes: 60 });
      user.set(rahim);
      TestBed.tick();
      await vi.waitFor(() => expect(sync().ready()).toBe(true));
      await open('phone');
      expect(plan().settings()?.minutes).toBe(60);
    });
  });

  it('works on without the server and catches up later', async () => {
    server.down = true;
    await open('phone');
    mistakes().add(mistake('offline'));
    await sync().sync();
    expect(prompts()).toEqual(['offline']);

    server.down = false;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(server.account('u1').items.size).toBe(1));
  });

  it('gets news when the learner comes back to the tab', async () => {
    await open('phone');
    server.handle('u1', {
      since: 0,
      changes: [
        {
          kind: 'lesson',
          key: 'reading:A1:x',
          base: 0,
          data: { best: 1, total: 2, completedAt: '2026-12-01T00:00:00Z' },
        },
      ],
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(lessons().get('reading:A1:x')?.best).toBe(1));
  });

  it('never mixes two learners on one device', async () => {
    await open('phone');
    mistakes().add(mistake('mine'));
    lessons().record('grammar:A1:sein', 5, 6);
    await sync().sync();
    user.set(null);
    TestBed.tick();
    expect(lessons().results()).toEqual({});

    user.set(nusrat);
    TestBed.tick();
    await vi.waitFor(() => expect(sync().ready()).toBe(true));
    await sync().sync();
    expect(prompts()).toEqual([]);
    expect(lessons().results()).toEqual({});
    expect(server.account('u2').items.size).toBe(0);
  });

  it('gives lesson results from before this feature to the signed-in learner', async () => {
    localStorage.setItem('ds.review.owner.v1', 'u1');
    localStorage.setItem(
      'ds.lessons.v1',
      JSON.stringify({
        'grammar:A1:sein': { best: 4, total: 6, completedAt: '2026-12-01' },
      }),
    );
    storage['old'] = { ...localStorage };
    localStorage.clear();
    await open('old');
    expect(lessons().get('grammar:A1:sein')?.best).toBe(4);
    await vi.waitFor(() => expect(server.account('u1').items.size).toBe(1));
    expect(localStorage.getItem('ds.lessons.v1')).toBeNull();
  });

  it('uploads a full notebook in several steps, and leaves out what is too long', async () => {
    await open('phone');
    for (let i = 0; i < 250; i++) mistakes().add(mistake(`m${i}`));
    mistakes().add(mistake('x'.repeat(1500)));
    await sync().sync();
    expect(server.account('u1').items.size).toBe(250);
    expect(
      Math.max(...server.requests.map((r) => r.changes.length)),
    ).toBeLessThanOrEqual(200);
  });
});
