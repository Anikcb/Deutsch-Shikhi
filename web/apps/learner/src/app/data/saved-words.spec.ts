import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService, UserProfile } from '@deutsch-shikhi/shared/api';
import { ReadingWord } from './lessons';
import { ReviewStore } from './review-store';
import { SavedWords } from './saved-words';
import { VocabularyEntry } from './vocabulary';

const entry = (
  level: string,
  word: string,
  partOfSpeech: string,
  article?: 'der' | 'die' | 'das',
) => ({ id: `id-${word}`, level, word, partOfSpeech, article }) as VocabularyEntry;

const word = (
  level: string,
  text: string,
  article?: 'der' | 'die' | 'das',
): ReadingWord => ({ forms: [text], word: text, article, level, en: '', bn: '' });

const vocabulary = (level: string) => `/api/content/levels/${level}/vocabulary`;

describe('SavedWords', () => {
  let http: HttpTestingController;
  let store: ReviewStore;
  let saved: SavedWords;
  const user = signal<UserProfile | null>(null);

  beforeEach(() => {
    localStorage.clear();
    user.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { user, status: signal('signed-out') },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(ReviewStore);
    saved = TestBed.inject(SavedWords);
  });

  afterEach(() => http.verify());

  it('makes the flashcard of a word due now, without counting a review', async () => {
    const before = Date.now();
    const result = saved.save(word('A1', 'Kaffee', 'der'));
    http
      .expectOne(vocabulary('A1'))
      .flush([entry('A1', 'Tee', 'noun', 'der'), entry('A1', 'Kaffee', 'noun', 'der')]);

    expect(await result).toBe('saved');
    const state = store.states()['A1:noun:Kaffee'];
    expect(state).toMatchObject({ interval: 0, reps: 0 });
    expect(state.due).toBeGreaterThanOrEqual(before);
    expect(state.due).toBeLessThanOrEqual(Date.now());
    expect(saved.levelOf(word('A1', 'Kaffee', 'der'))).toBe('A1');
  });

  it('finds the card in another level when the word list there has the word', async () => {
    const result = saved.save(word('A1', 'heißen'));
    http.expectOne(vocabulary('A1')).flush([]);
    await vi.waitFor(() =>
      http.expectOne(vocabulary('A2')).flush([]),
    );
    await vi.waitFor(() =>
      http.expectOne(vocabulary('B1')).flush([entry('B1', 'heißen', 'verb')]),
    );

    expect(await result).toBe('saved');
    expect(Object.keys(store.states())).toEqual(['B1:verb:heißen']);
    expect(saved.levelOf(word('A1', 'heißen'))).toBe('B1');
  });

  it('says when no word list has the word', async () => {
    const result = saved.save(word('B1', 'Basmatireis', 'der'));
    for (const level of ['B1', 'A1', 'A2'])
      await vi.waitFor(() => http.expectOne(vocabulary(level)).flush([]));

    expect(await result).toBe('no-card');
    expect(store.states()).toEqual({});
  });

  it('reports a failed download and can try again', async () => {
    const first = saved.save(word('A1', 'Kaffee', 'der'));
    http
      .expectOne(vocabulary('A1'))
      .flush('', { status: 404, statusText: 'Not Found' });
    expect(await first).toBe('failed');
    expect(store.states()).toEqual({});

    const second = saved.save(word('A1', 'Kaffee', 'der'));
    http.expectOne(vocabulary('A1')).flush([entry('A1', 'Kaffee', 'noun', 'der')]);
    expect(await second).toBe('saved');
  });

  it('leaves the schedule of a card the learner already has alone', async () => {
    const learned = { due: Date.now() + 9e8, interval: 10, reps: 3 };
    store.set('A1:noun:Kaffee', learned);

    expect(saved.levelOf(word('A1', 'Kaffee', 'der'))).toBe('A1');
    expect(await saved.save(word('A1', 'Kaffee', 'der'))).toBe('saved');
    expect(store.states()['A1:noun:Kaffee']).toEqual(learned);
  });

  it('downloads a word list once for several words', async () => {
    const first = saved.save(word('A1', 'Kaffee', 'der'));
    http
      .expectOne(vocabulary('A1'))
      .flush([entry('A1', 'Tee', 'noun', 'der'), entry('A1', 'Kaffee', 'noun', 'der')]);
    await first;

    expect(await saved.save(word('A1', 'Tee', 'der'))).toBe('saved');
  });

  it('sends the saved card to the account, not as a review', async () => {
    user.set({ id: 'u1' } as UserProfile);
    TestBed.tick();
    http.expectOne('/api/learning/progress').flush([]);

    const result = saved.save(word('A1', 'Kaffee', 'der'));
    http.expectOne(vocabulary('A1')).flush([entry('A1', 'Kaffee', 'noun', 'der')]);
    await result;

    const upload = http.expectOne('/api/learning/progress/import');
    expect(upload.request.body).toEqual({
      cards: [
        {
          level: 'A1',
          word: 'Kaffee',
          partOfSpeech: 'noun',
          vocabularyId: 'id-Kaffee',
          state: store.states()['A1:noun:Kaffee'],
        },
      ],
    });
    upload.flush({ added: 1, updated: 0, kept: 0 });
  });
});
