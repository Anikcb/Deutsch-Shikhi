import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DailyPlan } from '../../data/daily-plan';
import { ReviewStore } from '../../data/review-store';
import { VocabularyEntry } from '../../data/vocabulary';
import { Review } from './review';

const WORDS: VocabularyEntry[] = [
  {
    word: 'Haus',
    article: 'das',
    plural: 'Häuser',
    partOfSpeech: 'noun',
    level: 'A1',
    topic: 'Wohnen',
    meanings: { bn: 'বাড়ি', en: 'house' },
  },
  {
    word: 'Tisch',
    article: 'der',
    plural: 'Tische',
    partOfSpeech: 'noun',
    level: 'A1',
    topic: 'Wohnen',
    meanings: { bn: 'টেবিল', en: 'table' },
  },
];

describe('Review', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
  });

  async function open(code = 'A1') {
    const fixture = TestBed.createComponent(Review);
    fixture.componentRef.setInput('code', code);
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne(`/api/content/levels/${code}/vocabulary`)
      .flush(WORDS);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('flips a card, grades it and moves to the next one', async () => {
    const { fixture, el } = await open();
    expect(el.querySelector('.front .word')?.textContent).toContain('Haus');

    el.querySelector<HTMLButtonElement>('.fc')?.click();
    await fixture.whenStable();
    const good = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.rate button'),
    ).find((b) => b.textContent?.includes('Good'));
    if (!good) throw new Error('Good button missing');
    expect(good.textContent).toContain('1 day');
    good.click();
    await fixture.whenStable();

    expect(el.querySelector('.front .word')?.textContent).toContain('Tisch');
    expect(TestBed.inject(ReviewStore).states()['A1:noun:Haus'].interval).toBe(
      1,
    );
    expect(TestBed.inject(DailyPlan).done('cards:A1')).toBe(1);
  });

  it('grades with the number keys, but not with browser shortcuts like Cmd+3', async () => {
    const { fixture, el } = await open();
    const store = TestBed.inject(ReviewStore);
    el.querySelector<HTMLButtonElement>('.fc')?.click();
    await fixture.whenStable();

    for (const modifier of ['metaKey', 'ctrlKey', 'altKey']) {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: '3', [modifier]: true }),
      );
    }
    expect(store.states()).toEqual({});

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }));
    expect(store.states()['A1:noun:Haus'].interval).toBe(1);
  });

  it('says there is nothing to review when every card is scheduled for later', async () => {
    const later = { due: Date.now() + 9e8, interval: 10, reps: 3 };
    TestBed.inject(ReviewStore).replace({
      'A1:noun:Haus': later,
      'A1:noun:Tisch': later,
    });

    const { el } = await open();

    expect(el.textContent).toContain('Nothing to review right now');
    expect(el.textContent).not.toContain('Session complete');
  });

  it('shows a summary after the last card', async () => {
    const { fixture, el } = await open();
    for (let i = 0; i < WORDS.length; i++) {
      el.querySelector<HTMLButtonElement>('.fc')?.click();
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('.r-easy')?.click();
      await fixture.whenStable();
    }

    expect(el.textContent).toContain('Session complete');
    expect(el.querySelector('.t-easy')?.textContent).toBe('2');
  });

  it('reviews only the words of the level in the URL, with no level switch', async () => {
    const { el } = await open('A2');

    expect(el.querySelector('h1')?.textContent).toContain('A2 Flashcards');
    expect(el.querySelector('.seg')).toBeNull();
  });

  it('shows coming soon, without loading words, for a level with no word list', async () => {
    const fixture = TestBed.createComponent(Review);
    fixture.componentRef.setInput('code', 'B2');
    await fixture.whenStable();

    TestBed.inject(HttpTestingController).expectNone(() => true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'B2 flashcards are being prepared',
    );
  });
});
