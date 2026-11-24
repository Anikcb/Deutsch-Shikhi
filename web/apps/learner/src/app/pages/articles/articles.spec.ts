import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VocabularyEntry } from '../../data/vocabulary';
import { Articles, pickNouns } from './articles';

const noun = (
  word: string,
  article: 'der' | 'die' | 'das',
): VocabularyEntry => ({
  word,
  article,
  plural: null,
  partOfSpeech: 'noun',
  level: 'A1',
  topic: 'Test',
  meanings: { bn: word },
});

describe('pickNouns', () => {
  it('only uses nouns with a single article', () => {
    const words: VocabularyEntry[] = [
      noun('Haus', 'das'),
      { ...noun('Eltern', 'die'), pluralOnly: true },
      {
        word: 'gehen',
        partOfSpeech: 'verb',
        level: 'A1',
        topic: 'Alltag',
        meanings: { bn: 'যাওয়া' },
      },
    ];
    expect(pickNouns(words).map((w) => w.word)).toEqual(['Haus']);
  });
});

describe('Articles', () => {
  it('scores a correct answer and explains the rule', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(Articles);
    fixture.componentRef.setInput('code', 'A1');
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/content/levels/A1/vocabulary')
      .flush([noun('Wohnung', 'die')]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const die = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.art-btn'),
    ).find((b) => b.textContent?.trim() === 'die');
    die?.click();
    await fixture.whenStable();

    expect(el.querySelector('.tip')?.textContent).toContain('Richtig!');
    expect(el.querySelector('.tip')?.textContent).toContain('-ung');
    expect(el.textContent).toContain('score 1');
  });
});
