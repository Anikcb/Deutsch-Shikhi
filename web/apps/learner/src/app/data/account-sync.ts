import { HttpClient } from '@angular/common/http';
import {
  Injectable,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@deutsch-shikhi/shared/api';
import { DailyPlan } from './daily-plan';
import { LessonProgress } from './lesson-progress';
import { Mistakes } from './mistakes';

export const SYNC_URL = '/api/learning/sync';

export type SyncKind = 'mistake' | 'lesson' | 'plan';

/** An item as the Learning service stores it. */
export interface SyncItem {
  kind: SyncKind;
  key: string;
  /** Goes up with every change in the account. */
  version: number;
  data: object;
}

export interface SyncRequest {
  /** The version up to which this device knows the account. */
  since: number;
  /** `base` is the version this device last saw; the service refuses a change if it is outdated. */
  changes: { kind: SyncKind; key: string; base: number; data: object }[];
}

interface SyncResponse {
  version: number;
  items: SyncItem[];
}

/**
 * What a store needs to be kept in the account. The order in which devices merge must not matter:
 * all of them have to end up with the same data.
 */
export interface SyncedStore {
  /** Everything to keep in the account; reads signals, so changes are noticed. */
  synced(): Record<string, object>;
  /** Takes in what other devices saved. */
  merge(items: Record<string, object>): void;
}

/** The service's limits (SyncContracts.cs). */
const MAX_CHANGES = 200;
const MAX_KEY = 1000;
const MAX_DATA = 20_000;

/** Several answers in a row are sent together. */
const SEND_AFTER_MS = 3000;
/** The page does not wait longer than this for the account. */
const READY_AFTER_MS = 5000;
/** Enough for a full notebook, and an end if two devices keep answering each other. */
const MAX_ROUNDS = 10;

/** JSON with sorted keys, so that two devices never disagree about the order alone. */
const canonical = (data: object): string =>
  JSON.stringify(data, (_, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : value,
  );

/**
 * Keeps the mistake notebook, lesson results and daily plan of a signed-in learner the same on
 * all devices. The stores work on the device alone; this sends what they have and the account
 * lacks, and gives them what other devices saved. What could not be sent is found again by
 * comparing after the next page load, so nothing is lost offline. (Flashcards: ProgressSync.)
 */
@Injectable({ providedIn: 'root' })
export class AccountSync {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly mistakes = inject(Mistakes);
  private readonly stores: Record<SyncKind, SyncedStore> = {
    mistake: this.mistakes,
    lesson: inject(LessonProgress),
    plan: inject(DailyPlan),
  };

  /** The account being synced, and what is known about it. */
  private user: string | null = null;
  private since = 0;
  private pulled = false;
  private readonly known = new Map<string, { version: number; json: string }>();

  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly settled = signal<string | null>(null);

  /** False while the account's data may still be on its way after a page load or log-in. */
  readonly ready = computed(() => {
    const user = this.auth.user();
    return user ? this.settled() === user.id : this.auth.status() !== 'unknown';
  });

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    effect(() => {
      const user = this.auth.user()?.id ?? null;
      // ProgressSync switches the stores to the account; before that they hold someone else's data.
      const active = user !== null && this.mistakes.owner() === user;
      untracked(() => this.use(active ? user : null));
    });

    effect(() => {
      for (const store of Object.values(this.stores)) store.synced();
      untracked(() => this.sendSoon());
    });

    const catchUp = () => {
      if (document.visibilityState === 'visible') void this.sync();
    };
    document.addEventListener('visibilitychange', catchUp);
    window.addEventListener('online', catchUp);
  }

  /** Exchanges all changes now. It never fails: without the server the next call catches up. */
  async sync(): Promise<void> {
    if (this.user === null) return;
    this.again = true;
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  private use(user: string | null): void {
    if (user === this.user) return;
    clearTimeout(this.timer);
    this.user = user;
    this.since = 0;
    this.pulled = false;
    this.known.clear();
    this.settled.set(null);
    if (user === null) return;
    const settle = () => {
      if (this.user === user) this.settled.set(user);
    };
    setTimeout(settle, READY_AFTER_MS);
    void this.sync().then(settle);
  }

  private sendSoon(): void {
    clearTimeout(this.timer);
    if (this.user === null) return;
    this.timer = setTimeout(() => {
      if (this.changes().length) void this.sync();
    }, SEND_AFTER_MS);
  }

  private async run(): Promise<void> {
    while (this.again) {
      this.again = false;
      try {
        await this.exchange();
      } catch {
        // Offline or the service is down: everything is still on this device.
      }
    }
  }

  private async exchange(): Promise<void> {
    const user = this.user;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // The first request only asks, so that known data is not uploaded on every page load.
      const changes = this.pulled ? this.changes() : [];
      if (round > 0 && !changes.length) return;
      const request: SyncRequest = { since: this.since, changes };
      const response = await firstValueFrom(
        this.http.post<SyncResponse>(SYNC_URL, request),
      );
      if (this.user !== user) {
        // Another learner logged in meanwhile; their own sync starts over.
        this.again = this.user !== null;
        return;
      }
      this.receive(response);
    }
  }

  private receive({ version, items }: SyncResponse): void {
    this.since = version;
    this.pulled = true;
    for (const [kind, store] of Object.entries(this.stores)) {
      const news = items.filter((i) => i.kind === kind);
      if (!news.length) continue;
      for (const { key, version, data } of news)
        this.known.set(`${kind}|${key}`, { version, json: canonical(data) });
      store.merge(Object.fromEntries(news.map((i) => [i.key, i.data])));
    }
  }

  /** What this device has and the account lacks or has differently. */
  private changes(): SyncRequest['changes'] {
    const changes: SyncRequest['changes'] = [];
    for (const kind of Object.keys(this.stores) as SyncKind[]) {
      const items = untracked(() => this.stores[kind].synced());
      for (const [key, data] of Object.entries(items)) {
        const json = canonical(data);
        const known = this.known.get(`${kind}|${key}`);
        if (known?.json === json) continue;
        if (key.length > MAX_KEY || json.length > MAX_DATA) continue;
        changes.push({ kind, key, base: known?.version ?? 0, data });
        if (changes.length === MAX_CHANGES) return changes;
      }
    }
    return changes;
  }
}
