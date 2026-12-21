import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Speech } from '../../data/speech';
import { Mistakes } from '../../data/mistakes';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import {
  GrammarLesson,
  LessonSummary,
  ListeningLesson,
  ReadingLesson,
} from '../../data/lessons';
import { GrammarLessonPage } from '../grammar/grammar-lesson';
import { ListeningLessonPage } from '../listening/listening-lesson';
import { ReadingLessonPage } from '../reading/reading-lesson';
import { LessonListPage } from './lesson-list';

const text = (en: string) => ({ en, bn: en + ' (bn)' });

const LIST: LessonSummary[] = [
  {
    slug: 'plural',
    level: 'A1',
    title: text('Plural'),
    summary: text('…'),
    exercises: 6,
  },
  {
    slug: 'accusative',
    level: 'A1',
    title: text('Accusative'),
    summary: text('…'),
    exercises: 6,
  },
];

const GRAMMAR: GrammarLesson = {
  slug: 'plural',
  level: 'A1',
  title: text('Plural of nouns'),
  summary: text('Five endings.'),
  blocks: [
    { type: 'text', en: 'Learn the **plural**.', bn: 'বহুবচন শিখুন।' },
    {
      type: 'table',
      head: ['Singular', 'Plural'],
      rows: [['das Kind', 'die Kinder']],
    },
    {
      type: 'examples',
      items: [{ de: 'zwei **Kinder**', en: 'two children', bn: 'দুটি শিশু' }],
    },
  ],
  exercises: [
    {
      type: 'choice',
      prompt: 'das Kind → zwei ___',
      options: ['Kinder', 'Kinde'],
      answer: 0,
      explain: text('die Kinder'),
    },
  ],
  needsReview: ['bn'],
};

const LISTENING: ListeningLesson = {
  slug: 'im-cafe',
  level: 'A1',
  title: text('In a café'),
  summary: text('Ordering.'),
  situation: text('Rafi orders tea.'),
  speakers: [
    { id: 'k', name: 'Kellnerin', voice: 'female' },
    { id: 'r', name: 'Rafi', voice: 'male' },
  ],
  lines: [
    {
      speaker: 'k',
      de: 'Was möchten Sie?',
      en: 'What would you like?',
      bn: 'কী নেবেন?',
    },
    {
      speaker: 'r',
      de: 'Einen Tee, bitte.',
      en: 'A tea, please.',
      bn: 'এক কাপ চা।',
    },
  ],
  questions: [
    {
      type: 'choice',
      prompt: 'Was trinkt Rafi?',
      options: ['Tee', 'Kaffee'],
      answer: 0,
      explain: text('Tee'),
    },
  ],
};

const READING: ReadingLesson = {
  slug: 'mein-tag',
  level: 'A1',
  title: text('My day'),
  summary: text('…'),
  textType: 'story',
  paragraphs: [
    {
      de: 'Ich stehe früh auf.\nDann Kaffee!',
      en: 'I get up early.\nThen coffee!',
      bn: 'আমি তাড়াতাড়ি উঠি।\nতারপর কফি!',
    },
  ],
  words: [
    { forms: ['stehe', 'auf'], word: 'aufstehen', level: 'A1', en: 'to get up', bn: 'ঘুম থেকে ওঠা' },
    { forms: ['Kaffee'], word: 'Kaffee', article: 'der', level: 'A1', en: 'coffee', bn: 'কফি' },
  ],
  questions: [
    {
      type: 'choice',
      prompt: 'Nadia steht spät auf.',
      options: ['Richtig', 'Falsch'],
      answer: 1,
      explain: text('früh'),
    },
  ],
};

describe('lesson pages', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const el = () => harness.routeNativeElement as HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            {
              path: 'levels/:code/grammar',
              component: LessonListPage,
              data: { kind: 'grammar' },
            },
            {
              path: 'levels/:code/grammar/:slug',
              component: GrammarLessonPage,
            },
            {
              path: 'levels/:code/listening/:slug',
              component: ListeningLessonPage,
            },
            {
              path: 'levels/:code/reading/:slug',
              component: ReadingLessonPage,
            },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    harness = await RouterTestingHarness.create();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('stops the voice when the learner leaves a grammar lesson', async () => {
    await harness.navigateByUrl('/levels/A1/grammar/plural');
    http.expectOne('/api/content/levels/A1/grammar/plural').flush(GRAMMAR);
    http.expectOne('/api/content/levels/A1/grammar').flush(LIST);
    const stop = vi.spyOn(TestBed.inject(Speech), 'stop');

    await harness.navigateByUrl('/levels/A1/grammar');
    http.expectOne('/api/content/levels/A1/grammar').flush(LIST);

    expect(stop).toHaveBeenCalled();
  });

  it("lists a level's grammar lessons and marks the finished ones", async () => {
    TestBed.inject(LessonProgress).record(
      lessonKey('grammar', 'A1', 'accusative'),
      5,
      6,
    );
    await harness.navigateByUrl('/levels/A1/grammar');
    http.expectOne('/api/content/levels/A1/grammar').flush(LIST);
    await harness.fixture.whenStable();

    const links = Array.from(el().querySelectorAll('a.lesson'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/levels/A1/grammar/plural',
      '/levels/A1/grammar/accusative',
    ]);
    expect(links[1].classList).toContain('done');
    expect(links[1].textContent).toContain('5/6');
    expect(el().textContent).toContain('1 of 2 done');
  });

  it('says a level without lessons is being prepared', async () => {
    await harness.navigateByUrl('/levels/B1/grammar');
    http.expectOne('/api/content/levels/B1/grammar').flush([]);
    await harness.fixture.whenStable();

    expect(el().textContent).toContain('B1 Grammar is being prepared');
  });

  it('shows a grammar lesson and records the result when the exercises are done', async () => {
    await harness.navigateByUrl('/levels/A1/grammar/plural');
    http.expectOne('/api/content/levels/A1/grammar/plural').flush(GRAMMAR);
    http.expectOne('/api/content/levels/A1/grammar').flush(LIST);
    await harness.fixture.whenStable();

    expect(el().querySelector('h1')?.textContent).toContain('Plural of nouns');
    expect(el().querySelector('.text b')?.textContent).toBe('plural');
    expect(el().querySelector('td')?.textContent).toBe('das Kind');
    expect(el().textContent).toContain(
      'waiting for review by a native speaker',
    );
    expect(el().querySelector('.pager .btn-brand')?.getAttribute('href')).toBe(
      '/levels/A1/grammar/accusative',
    );

    el().querySelector<HTMLButtonElement>('.option')?.click();
    await harness.fixture.whenStable();
    el().querySelector<HTMLButtonElement>('.feedback .btn')?.click();
    await harness.fixture.whenStable();

    expect(
      TestBed.inject(LessonProgress).get(lessonKey('grammar', 'A1', 'plural'))
        ?.best,
    ).toBe(1);
  });

  it('puts wrong answers in the notebook, with the text or recording they are about', async () => {
    const mistakes = TestBed.inject(Mistakes);
    const answerWrong = async (option: number) => {
      await harness.fixture.whenStable();
      el().querySelectorAll<HTMLButtonElement>('.option')[option].click();
      await harness.fixture.whenStable();
    };

    await harness.navigateByUrl('/levels/A1/grammar/plural');
    http.expectOne('/api/content/levels/A1/grammar/plural').flush(GRAMMAR);
    http.expectOne('/api/content/levels/A1/grammar').flush(LIST);
    await answerWrong(1);
    await harness.navigateByUrl('/levels/A1/reading/mein-tag');
    http.expectOne('/api/content/levels/A1/reading/mein-tag').flush(READING);
    http.expectOne('/api/content/levels/A1/reading').flush([]);
    await answerWrong(0);
    await harness.navigateByUrl('/levels/A1/listening/im-cafe');
    http.expectOne('/api/content/levels/A1/listening/im-cafe').flush(LISTENING);
    http.expectOne('/api/content/levels/A1/listening').flush([]);
    await answerWrong(1);

    const of = (source: string) =>
      mistakes.ofLevel('A1').find((m) => m.source === source);
    expect(of('grammar')).toMatchObject({
      slug: 'plural',
      yours: 'Kinde',
      task: GRAMMAR.exercises[0],
    });
    expect(of('reading')?.material).toEqual({
      kind: 'text',
      lines: [{ de: 'Ich stehe früh auf.\nDann Kaffee!' }],
    });
    expect(of('listening')?.material).toEqual({
      kind: 'recording',
      lines: [
        { label: 'Kellnerin', voice: 'female', de: 'Was möchten Sie?' },
        { label: 'Rafi', voice: 'male', de: 'Einen Tee, bitte.' },
      ],
    });
  });

  it('keeps the transcript of a recording hidden until asked for', async () => {
    // A device with a German voice: the transcript starts hidden.
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        addEventListener: () => undefined,
        cancel: () => undefined,
        speak: () => undefined,
      },
    });
    onTestFinished(() => {
      delete (window as { speechSynthesis?: unknown }).speechSynthesis;
    });
    await harness.navigateByUrl('/levels/A1/listening/im-cafe');
    http.expectOne('/api/content/levels/A1/listening/im-cafe').flush(LISTENING);
    http.expectOne('/api/content/levels/A1/listening').flush([]);
    await harness.fixture.whenStable();

    expect(el().textContent).toContain('Rafi orders tea.');
    expect(el().querySelector('.transcript')).toBeNull();
    expect(el().querySelector('.questions')?.textContent).toContain(
      'Was trinkt Rafi?',
    );

    const show = Array.from(
      el().querySelectorAll<HTMLButtonElement>('.toggles button'),
    ).find((b) => b.textContent?.includes('transcript'));
    show?.click();
    await harness.fixture.whenStable();

    const lines = Array.from(el().querySelectorAll('.transcript .de')).map(
      (p) => p.textContent,
    );
    expect(lines).toEqual(['Was möchten Sie?', 'Einen Tee, bitte.']);
    expect(el().querySelector('.transcript .who')?.textContent).toBe(
      'Kellnerin',
    );
  });

  it('shows a reading text whose key words open their meaning', async () => {
    await harness.navigateByUrl('/levels/A1/reading/mein-tag');
    http.expectOne('/api/content/levels/A1/reading/mein-tag').flush(READING);
    http.expectOne('/api/content/levels/A1/reading').flush([]);
    await harness.fixture.whenStable();

    const lines = Array.from(el().querySelectorAll('.text .line')).map(
      (l) => l.textContent,
    );
    expect(lines).toEqual(['Ich stehe früh auf.', 'Dann Kaffee!']);
    const words = Array.from(el().querySelectorAll<HTMLButtonElement>('.w'));
    expect(words.map((w) => w.textContent)).toEqual(['stehe', 'auf', 'Kaffee']);
    expect(el().querySelector('.text .bn')).toBeNull();

    words[2].click();
    await harness.fixture.whenStable();

    const card = el().querySelector('.word-card');
    expect(card?.querySelector('.headword')?.textContent).toContain('der');
    expect(card?.querySelector('.headword')?.textContent).toContain('Kaffee');
    expect(card?.querySelector('.meaning-bn')?.textContent).toBe('কফি');
    expect(el().querySelector('.levels')?.textContent).toContain('A1');
    expect(el().querySelector('.questions')?.textContent).toContain(
      'Nadia steht spät auf.',
    );
  });

  describe('saving a word from a reading text', () => {
    const save = () =>
      el().querySelector<HTMLButtonElement>('.word-card .save');
    const status = () =>
      el().querySelector('.word-card .save-status')?.textContent ?? '';

    async function openKaffee() {
      await harness.navigateByUrl('/levels/A1/reading/mein-tag');
      http.expectOne('/api/content/levels/A1/reading/mein-tag').flush(READING);
      http.expectOne('/api/content/levels/A1/reading').flush([]);
      await harness.fixture.whenStable();
      el().querySelectorAll<HTMLButtonElement>('.w')[2].click();
      await harness.fixture.whenStable();
    }

    it('adds it to the flashcards and links to them', async () => {
      await openKaffee();
      expect(save()?.textContent).toContain('Add to flashcards');

      save()?.click();
      http.expectOne('/api/content/levels/A1/vocabulary').flush([
        {
          word: 'Kaffee',
          article: 'der',
          partOfSpeech: 'noun',
          level: 'A1',
          topic: 'Essen',
          meanings: { bn: 'কফি' },
        },
      ]);
      await vi.waitFor(async () => {
        await harness.fixture.whenStable();
        expect(status()).toContain('In your A1 flashcards');
      });

      expect(save()).toBeNull();
      expect(
        el().querySelector('.word-card .save-status a')?.getAttribute('href'),
      ).toBe('/levels/A1/flashcards');
    });

    it('says when it did not work, for that word only', async () => {
      await openKaffee();
      save()?.click();
      http
        .expectOne('/api/content/levels/A1/vocabulary')
        .flush('', { status: 404, statusText: 'Not Found' });
      await vi.waitFor(async () => {
        await harness.fixture.whenStable();
        expect(status()).toContain('could not be added');
      });
      expect(save()?.disabled).toBe(false);

      el().querySelectorAll<HTMLButtonElement>('.w')[0].click();
      await harness.fixture.whenStable();
      expect(status()).toBe('');
    });
  });
});
