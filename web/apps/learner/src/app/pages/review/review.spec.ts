import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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

  async function open() {
    const fixture = TestBed.createComponent(Review);
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/content/levels/A1/vocabulary')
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
});
