import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Mistakes } from '../../data/mistakes';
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
  async function open() {
    localStorage.clear();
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
    const pick = async (article: string) => {
      Array.from(el.querySelectorAll<HTMLButtonElement>('.art-btn'))
        .find((b) => b.textContent?.trim() === article)
        ?.click();
      await fixture.whenStable();
    };
    return { el, pick };
  }

  it('scores a correct answer and explains the rule', async () => {
    const { el, pick } = await open();
    await pick('die');

    expect(el.querySelector('.tip')?.textContent).toContain('Richtig!');
    expect(el.querySelector('.tip')?.textContent).toContain('-ung');
    expect(el.textContent).toContain('score 1');
    expect(TestBed.inject(Mistakes).ofLevel('A1')).toEqual([]);
  });

  it('puts a wrong article in the notebook as a question with its rule', async () => {
    const { pick } = await open();
    await pick('das');

    const [mistake] = TestBed.inject(Mistakes).ofLevel('A1');
    expect(mistake).toMatchObject({
      source: 'articles',
      yours: 'das',
      task: {
        type: 'choice',
        prompt: '___ Wohnung',
        options: ['der', 'die', 'das'],
        answer: 1,
      },
    });
    expect(mistake.task).toHaveProperty(
      'explain.en',
      expect.stringContaining('-ung'),
    );
  });
});
