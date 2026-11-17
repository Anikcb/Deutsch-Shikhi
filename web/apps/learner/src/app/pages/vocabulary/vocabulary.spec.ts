import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { VocabularyEntry } from '../../data/vocabulary';
import { VocabularyPage } from './vocabulary';

/** Fails the test with a clear message when an expected element is missing. */
function required<T>(value: T | null | undefined, what: string): T {
  if (value == null) throw new Error(`Expected ${what} to exist`);
  return value;
}

const WORDS: VocabularyEntry[] = [
  {
    word: 'Haus',
    article: 'das',
    plural: 'Häuser',
    partOfSpeech: 'noun',
    level: 'A1',
    topic: 'Wohnen',
    meanings: { bn: 'বাড়ি', en: 'house' },
    examples: [{ de: 'Das Haus ist groß.', bn: 'বাড়িটা বড়।' }],
  },
  {
    word: 'Eltern',
    article: 'die',
    plural: null,
    pluralOnly: true,
    partOfSpeech: 'noun',
    level: 'A1',
    topic: 'Familie',
    meanings: { bn: 'বাবা-মা', en: 'parents' },
  },
  {
    word: 'aufstehen',
    partOfSpeech: 'verb',
    level: 'A1',
    topic: 'Alltag',
    meanings: { bn: 'ঘুম থেকে ওঠা', en: 'get up' },
    verb: {
      separablePrefix: 'auf',
      auxiliary: 'sein',
      praesens: {
        ich: 'stehe auf',
        du: 'stehst auf',
        er: 'steht auf',
        wir: 'stehen auf',
        ihr: 'steht auf',
        sie: 'stehen auf',
      },
      praeteritum: 'stand auf',
      partizip2: 'aufgestanden',
    },
  },
];

describe('VocabularyPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const el = () => harness.routeNativeElement as HTMLElement;
  const cards = () => Array.from(el().querySelectorAll('article.word'));
  const words = () =>
    cards().map((c) => c.querySelector('h3')?.textContent?.trim());
  const button = (label: string) =>
    required(
      Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes(label),
      ),
      `button "${label}"`,
    );

  async function open(url: string, data: VocabularyEntry[] | null) {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, VocabularyPage);
    http = TestBed.inject(HttpTestingController);
    const level = url.split('/')[2].split('?')[0].toUpperCase();
    http.expectOne('/api/content/levels').flush([
      { code: 'A1', entries: 3, topics: [] },
      { code: 'A2', entries: 2, topics: [] },
    ]);
    const request = http.expectOne(`/api/content/levels/${level}/vocabulary`);
    if (data) {
      request.flush(data);
    } else {
      request.flush('Not found', { status: 404, statusText: 'Not Found' });
    }
    await harness.fixture.whenStable();
  }

  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [{ path: 'levels/:code/vocabulary', component: VocabularyPage }],
          withComponentInputBinding(),
        ),
      ],
    }),
  );

  afterEach(() => http.verify());

  it('shows every word with article, plural and Bengali meaning', async () => {
    await open('/levels/A1/vocabulary', WORDS);

    expect(words()).toEqual(['das Haus', 'die Eltern', 'aufstehen']);
    expect(cards()[0].textContent).toContain('Pl. die Häuser');
    expect(cards()[0].textContent).toContain('বাড়ি');
    expect(cards()[1].textContent).toContain('plural only');
    expect(el().querySelector('h1')?.textContent).toContain('A1 Vocabulary');
  });

  it('shows the word count of each level from the Content service', async () => {
    await open('/levels/A1/vocabulary', WORDS);

    const levelLinks = Array.from(el().querySelectorAll('nav.seg a')).map((a) =>
      a.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(levelLinks).toEqual(['A1 · 3', 'A2 · 2']);
  });

  it('searches German, Bengali and English', async () => {
    await open('/levels/A1/vocabulary', WORDS);
    const input = required(
      el().querySelector<HTMLInputElement>('input[type=search]'),
      'search box',
    );

    input.value = 'বাবা';
    input.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    expect(words()).toEqual(['die Eltern']);

    input.value = 'HOUSE';
    input.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    expect(words()).toEqual(['das Haus']);
  });

  it('filters by word type and by topic', async () => {
    await open('/levels/A1/vocabulary', WORDS);

    button('Verbs').click();
    await harness.fixture.whenStable();
    expect(words()).toEqual(['aufstehen']);
    expect(cards()[0].textContent).toContain('stehen auf');
    expect(cards()[0].textContent).toContain('ist aufgestanden');

    button('All words').click();
    button('Familie').click();
    await harness.fixture.whenStable();
    expect(words()).toEqual(['die Eltern']);
  });

  it('starts with the search from the ?q= parameter', async () => {
    await open('/levels/A1/vocabulary?q=parents', WORDS);

    expect(words()).toEqual(['die Eltern']);
  });

  it('shows a coming-soon message when a level has no word list yet', async () => {
    await open('/levels/C2/vocabulary', null);

    expect(el().textContent).toContain('C2 vocabulary is being prepared');
    expect(cards()).toHaveLength(0);
  });
});
