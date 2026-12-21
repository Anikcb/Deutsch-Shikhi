import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService, AuthStatus, UserProfile } from '@deutsch-shikhi/shared/api';
import { DailyPlan } from './daily-plan';
import { Mistakes } from './mistakes';
import { CardDto, ProgressSync } from './progress-sync';
import { ReviewStore, isNewer } from './review-store';
import { VocabularyEntry } from './vocabulary';

const DAY = 86_400_000;
const user = { id: 'u1', displayName: 'Rahim' } as UserProfile;

const card = (word: string, reps: number, due = 1000): CardDto => ({
  level: 'A1',
  word,
  partOfSpeech: 'noun',
  vocabularyId: null,
  state: { due, interval: reps, reps },
});

describe('ProgressSync', () => {
  let http: HttpTestingController;
  let store: ReviewStore;
  const signedIn = signal<UserProfile | null>(null);
  const withoutUser = signal<AuthStatus>('signed-out');
  const status = computed<AuthStatus>(() => (signedIn() ? 'signed-in' : withoutUser()));

  beforeEach(() => {
    localStorage.clear();
    signedIn.set(null);
    withoutUser.set('signed-out');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signedIn, status } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(ReviewStore);
  });

  afterEach(() => http.verify());

  async function signIn(): Promise<ProgressSync> {
    const sync = TestBed.inject(ProgressSync);
    signedIn.set(user);
    TestBed.tick();
    return sync;
  }

  it('prefers more reviews, then the later due date', () => {
    expect(isNewer({ due: 1, interval: 1, reps: 3 }, { due: 9, interval: 9, reps: 2 })).toBe(true);
    expect(isNewer({ due: 5, interval: 1, reps: 2 }, { due: 9, interval: 1, reps: 2 })).toBe(false);
  });

  it('merges account and device progress on sign-in and uploads what the account lacks', async () => {
    store.replace({
      'A1:noun:Haus': { due: 1000, interval: 6, reps: 4 }, // ahead of the account
      'A1:noun:Brot': { due: 1000, interval: 1, reps: 1 }, // behind the account
      'A2:noun:Gleis': { due: 1000, interval: 0, reps: 1 }, // only on this device
    });

    const sync = await signIn();
    http.expectOne('/api/learning/progress').flush([card('Haus', 2), card('Brot', 5), card('Tisch', 3)]);
    await Promise.resolve();
    const upload = http.expectOne('/api/learning/progress/import');
    upload.flush({ added: 1, updated: 1, kept: 0 });
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));

    expect((upload.request.body as { cards: { word: string }[] }).cards.map((c) => c.word)).toEqual(['Haus', 'Gleis']);
    expect(store.states()['A1:noun:Haus'].reps).toBe(4);
    expect(store.states()['A1:noun:Brot'].reps).toBe(5);
    expect(store.states()['A1:noun:Tisch'].reps).toBe(3);
  });

  it('sends each review and adopts the account state when another device was further', async () => {
    const sync = await signIn();
    http.expectOne('/api/learning/progress').flush([]);
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));

    const entry = { id: 'v1', level: 'A1', word: 'Haus', partOfSpeech: 'noun' } as VocabularyEntry;
    sync.record(entry, 'good', { due: DAY, interval: 1, reps: 1 });
    const request = http.expectOne('/api/learning/reviews');
    expect(request.request.body).toMatchObject({ vocabularyId: 'v1', grade: 'good' });
    request.flush(card('Haus', 7, 5 * DAY));

    expect(store.states()['A1:noun:Haus'].reps).toBe(7);
  });

  it('keeps progress on the device when the service is unreachable', async () => {
    store.replace({ 'A1:noun:Haus': { due: 1000, interval: 1, reps: 1 } });

    const sync = await signIn();
    http.expectOne('/api/learning/progress').flush(null, { status: 502, statusText: 'Bad Gateway' });
    await vi.waitFor(() => expect(sync.status()).toBe('offline'));

    expect(store.states()['A1:noun:Haus'].reps).toBe(1);
  });

  describe('on a shared device', () => {
    const second = { id: 'u2', displayName: 'Karim' } as UserProfile;
    const haus = { 'A1:noun:Haus': { due: 1000, interval: 1, reps: 1 } };

    async function firstLearnerReviewsAndLogsOut(): Promise<ProgressSync> {
      const sync = await signIn();
      http.expectOne('/api/learning/progress').flush([]);
      await vi.waitFor(() => expect(sync.status()).toBe('synced'));
      store.replace(haus);
      signedIn.set(null);
      TestBed.tick();
      return sync;
    }

    it("hides a learner's cards after logout and never gives them to the next account", async () => {
      const sync = await firstLearnerReviewsAndLogsOut();
      expect(store.states()).toEqual({});

      signedIn.set(second);
      TestBed.tick();
      http.expectOne('/api/learning/progress').flush([]);
      await vi.waitFor(() => expect(sync.status()).toBe('synced'));

      http.expectNone('/api/learning/progress/import');
      expect(store.states()).toEqual({});
    });

    it('uploads reviews the first learner could not send, when they log in again', async () => {
      const sync = await firstLearnerReviewsAndLogsOut();

      signedIn.set(user);
      TestBed.tick();
      expect(store.states()).toEqual(haus);
      http.expectOne('/api/learning/progress').flush([]);
      await Promise.resolve();
      http.expectOne('/api/learning/progress/import').flush({ added: 1, updated: 0, kept: 0 });
      await vi.waitFor(() => expect(sync.status()).toBe('synced'));
    });

    it('moves reviews made without an account to the one that logs in, once', async () => {
      store.replace(haus);
      const sync = await signIn();
      http.expectOne('/api/learning/progress').flush([]);
      await Promise.resolve();
      http.expectOne('/api/learning/progress/import').flush({ added: 1, updated: 0, kept: 0 });
      await vi.waitFor(() => expect(sync.status()).toBe('synced'));

      signedIn.set(null);
      TestBed.tick();

      expect(store.states()).toEqual({});
    });

    it('ignores answers that arrive after the learner has logged out', async () => {
      const sync = await signIn();
      const progress = http.expectOne('/api/learning/progress');
      sync.record({ level: 'A1', word: 'Haus', partOfSpeech: 'noun' } as VocabularyEntry, 'good', {
        due: DAY,
        interval: 1,
        reps: 1,
      });
      const review = http.expectOne('/api/learning/reviews');
      signedIn.set(null);
      TestBed.tick();

      progress.flush([card('Tisch', 3)]);
      review.flush(card('Haus', 7));
      await new Promise((done) => setTimeout(done));

      expect(store.states()).toEqual({});
      expect(sync.status()).toBe('local');
    });

    it("still shows a learner's own cards while the account server is unreachable", async () => {
      const sync = await signIn();
      http.expectOne('/api/learning/progress').flush([]);
      await vi.waitFor(() => expect(sync.status()).toBe('synced'));
      store.replace(haus);

      withoutUser.set('unreachable');
      signedIn.set(null);
      TestBed.tick();

      expect(store.states()).toEqual(haus);
    });
  });

  it("keeps each learner's mistakes and plan to themselves", async () => {
    const mistakes = TestBed.inject(Mistakes);
    mistakes.add({
      source: 'grammar',
      level: 'A1',
      yours: 'bist',
      task: {
        type: 'fill',
        prompt: 'Ich ___',
        answers: ['bin'],
        explain: { en: '', bn: '' },
      },
    });
    await signIn();
    http.expectOne('/api/learning/progress').flush([]);
    expect(mistakes.ofLevel('A1')).toHaveLength(1);
    const plan = TestBed.inject(DailyPlan);
    plan.configure({ level: 'A1', minutes: 20, examDate: null });

    signedIn.set(null);
    TestBed.tick();
    expect(mistakes.ofLevel('A1')).toEqual([]);
    expect(plan.settings()).toBeNull();
  });

  it('does nothing while signed out', () => {
    const sync = TestBed.inject(ProgressSync);
    TestBed.tick();

    sync.record({ level: 'A1', word: 'Haus', partOfSpeech: 'noun' } as VocabularyEntry, 'good', {
      due: DAY,
      interval: 1,
      reps: 1,
    });

    expect(sync.status()).toBe('local');
    http.expectNone('/api/learning/reviews');
  });
});
