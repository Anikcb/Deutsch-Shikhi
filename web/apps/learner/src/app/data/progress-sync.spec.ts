import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService, UserProfile } from '@deutsch-shikhi/shared/api';
import { CardDto, ProgressSync, isNewer } from './progress-sync';
import { ReviewStore } from './review-store';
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

  beforeEach(() => {
    localStorage.clear();
    signedIn.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signedIn } },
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
