import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { VocabularyEntry } from '../../data/vocabulary';
import { Dictation } from './dictation';

const WORDS: VocabularyEntry[] = [
  {
    word: 'Honig',
    article: 'der',
    partOfSpeech: 'noun',
    level: 'A1',
    topic: 'Essen',
    meanings: { bn: 'মধু', en: 'honey' },
    examples: [{ de: 'Honig ist süß.' }],
  },
];

describe('Dictation', () => {
  const speech = {
    supported: true,
    speaking: signal(false),
    speak: vi.fn(),
    stop: vi.fn(),
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    speech.supported = true;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Speech, useValue: speech },
      ],
    });
  });

  async function open(words = WORDS) {
    const fixture = TestBed.createComponent(Dictation);
    fixture.componentRef.setInput('code', 'A1');
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/content/levels/A1/vocabulary')
      .flush(words);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (name: string) => {
      const found = Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(name),
      );
      if (!found) throw new Error(`No button "${name}"`);
      return found;
    };
    const click = async (name: string) => {
      button(name).click();
      await fixture.whenStable();
    };
    const type = async (text: string) => {
      const input = el.querySelector<HTMLInputElement>('input.answer');
      if (!input) throw new Error('No answer field');
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { fixture, el, button, click, type };
  }

  it('plays the sentence without showing it, also slowly', async () => {
    const { el, click } = await open();
    expect(el.textContent).not.toContain('süß');
    expect(el.textContent).toContain('3 words');

    await click('Play');
    await click('Slower');

    const [normal, slow] = speech.speak.mock.calls;
    expect(normal[0]).toBe('Honig ist süß.');
    expect(slow[0]).toBe('Honig ist süß.');
    expect(slow[2]).toBeLessThan(normal[2]);
  });

  it('checks the answer, explains the word and records the round', async () => {
    const { el, click, type } = await open();
    await type('Honig ist suss');
    await click('Check');

    expect(el.querySelector('.verdict')?.textContent).toContain('Not quite');
    expect(el.querySelector('.correct')?.textContent).toContain('Honig ist süß.');
    expect(el.textContent).toContain('মধু');

    await click('See result');
    expect(el.querySelector('.score')?.textContent).toContain('0 / 1');
    expect(el.querySelector('.missed')?.textContent).toContain('Honig ist süß.');

    await click('Another round');
    await type('Honig ist süß');
    await click('Check');
    expect(el.querySelector('.verdict')?.textContent).toContain('Richtig');
    await click('See result');

    expect(el.querySelector('.score')?.textContent).toContain('1 / 1');
    expect(
      TestBed.inject(LessonProgress).get(lessonKey('dictation', 'A1')),
    ).toMatchObject({ best: 1, total: 1 });
  });

  it('puts a sentence with mistakes in the notebook, a right one not', async () => {
    const { click, type } = await open();
    const mistakes = TestBed.inject(Mistakes);
    await type('Honig ist süß');
    await click('Check');
    expect(mistakes.ofLevel('A1')).toEqual([]);
    await click('See result');
    await click('Another round');
    await type('Honig ist suss');
    await click('Check');
    expect(mistakes.ofLevel('A1')).toMatchObject([
      {
        source: 'dictation',
        yours: 'Honig ist suss',
        task: { type: 'dictation', text: 'Honig ist süß.', word: 'der Honig' },
      },
    ]);
  });

  it('types German letters from the buttons', async () => {
    const { el, button, click, type } = await open();
    expect(button('Check').disabled).toBe(true);
    await type('Honig ist s');
    await click('ü');
    await click('ß');
    expect(el.querySelector<HTMLInputElement>('input.answer')?.value).toBe(
      'Honig ist süß',
    );
  });

  it('shows the sentence to a learner who gives up', async () => {
    const { el, click } = await open();
    await click('Show answer');
    expect(el.querySelector('.correct')?.textContent).toContain('Honig ist süß.');
    expect(el.querySelector('.verdict')?.textContent).not.toContain('Richtig');
  });

  it('says when the browser cannot read aloud', async () => {
    speech.supported = false;
    const { el } = await open();
    expect(el.textContent).toContain('cannot read German aloud');
    expect(el.querySelector('input.answer')).toBeNull();
  });

  it('says when a level has no usable sentences', async () => {
    const { el } = await open([]);
    expect(el.textContent).toContain('No sentences yet');
  });

  it('stops the voice when the learner leaves', async () => {
    const { fixture } = await open();
    speech.stop.mockClear();
    fixture.destroy();
    expect(speech.stop).toHaveBeenCalled();
  });
});
