import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Mistakes, NewMistake } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { MistakesPage } from './mistakes';

const DAY = 86_400_000;
const text = (en: string) => ({ en, bn: en });

const GRAMMAR: NewMistake = {
  source: 'grammar',
  level: 'A1',
  slug: 'sein',
  title: text('The verb sein'),
  yours: 'bist',
  task: {
    type: 'choice',
    prompt: 'Ich ___ da.',
    options: ['bin', 'bist'],
    answer: 0,
    explain: text('ich → **bin**'),
  },
};
const LISTENING: NewMistake = {
  source: 'listening',
  level: 'A1',
  slug: 'im-cafe',
  title: text('In a café'),
  yours: 'Kaffee',
  material: {
    kind: 'recording',
    lines: [{ de: 'Einen Tee, bitte.', label: 'Rafi', voice: 'male' }],
  },
  task: {
    type: 'choice',
    prompt: 'Was trinkt Rafi?',
    options: ['Tee', 'Kaffee'],
    answer: 0,
    explain: text('Tee'),
  },
};
const DICTATION: NewMistake = {
  source: 'dictation',
  level: 'A1',
  yours: '',
  task: {
    type: 'dictation',
    text: 'Honig ist süß.',
    word: 'der Honig',
    meanings: { bn: 'মধু' },
  },
};

describe('MistakesPage', () => {
  const speech = {
    supported: true,
    speaking: signal(false),
    speak: vi.fn(),
    speakAll: vi.fn(),
    stop: vi.fn(),
  };
  let fixture: ComponentFixture<MistakesPage>;
  let store: Mistakes;
  const el = () => fixture.nativeElement as HTMLElement;
  const find = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    );
  async function click(name: string) {
    const button = find(name);
    if (!button) throw new Error(`No button "${name}"`);
    button.click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    speech.supported = true;
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Speech, useValue: speech }],
    });
    store = TestBed.inject(Mistakes);
  });

  async function open(code = 'A1') {
    fixture = TestBed.createComponent(MistakesPage);
    fixture.componentRef.setInput('code', code);
    await fixture.whenStable();
  }

  it('says how the notebook fills up while it is empty', async () => {
    store.add({ ...GRAMMAR, level: 'A2' });
    await open();
    expect(el().textContent).toContain('No mistakes yet');
    expect(find('Practise')).toBeUndefined();
  });

  it('lists the mistakes with a link to the lesson, the answer folded away', async () => {
    store.add(GRAMMAR);
    await open();
    const item = el().querySelector('.mistake');
    expect(item?.textContent).toContain('Ich … da.');
    expect(item?.querySelector('details')?.open).toBe(false);
    expect(item?.querySelector('details')?.textContent).toContain('bist');
    expect(item?.querySelector('a')?.getAttribute('href')).toBe(
      '/levels/A1/grammar/sein',
    );
  });

  it('removes a mistake the learner does not want to keep', async () => {
    store.add(GRAMMAR);
    await open();
    await click('Remove');
    expect(el().textContent).toContain('No mistakes yet');
  });

  it('practises what is due; right answers come back later, wrong ones at once', async () => {
    store.add(GRAMMAR, 1000);
    store.add(LISTENING, 2000);
    await open();
    await click('Practise 2 now');

    expect(el().textContent).toContain('1 of 2');
    await click('bin');
    await click('Next');
    expect(el().textContent).toContain('Was trinkt Rafi?');
    await click('Kaffee');
    await click('Next');

    expect(el().querySelector('.score')?.textContent).toContain('1 / 2');
    const [due, ...others] = store.due('A1');
    expect(others).toEqual([]);
    expect(due).toMatchObject({ source: 'listening', times: 2 });
    await click('Practise 1 more');
    expect(el().textContent).toContain('Was trinkt Rafi?');
    expect(el().querySelector('.option.wrong')).toBeNull();
  });

  it('plays the recording of a question and shows its words only afterwards', async () => {
    store.add(LISTENING);
    await open();
    await click('Practise 1 now');
    expect(el().textContent).not.toContain('Einen Tee, bitte.');
    await click('Play');
    expect(speech.speakAll).toHaveBeenCalledWith([
      { text: 'Einen Tee, bitte.', voice: 'male' },
    ]);
    await click('Tee');
    expect(el().textContent).toContain('Einen Tee, bitte.');
  });

  it('celebrates a mistake that is fixed', async () => {
    const now = Date.now();
    store.add(GRAMMAR, now - 9 * DAY);
    const [{ id }] = store.ofLevel('A1');
    store.answer(id, true, 'bin', now - 9 * DAY);
    store.answer(id, true, 'bin', now - 8 * DAY);
    await open();
    expect(el().querySelector('.mistake')?.textContent).toContain('2 of 3');
    await click('Practise 1 now');
    await click('bin');
    await click('Next');
    expect(el().textContent).toContain('1 mistake fixed');
    expect(store.ofLevel('A1')).toEqual([]);
  });

  it('asks for a dictation sentence again', async () => {
    store.add(DICTATION);
    await open();
    await click('Practise 1 now');
    expect(el().textContent).not.toContain('Honig ist süß.');
    const input = el().querySelector<HTMLInputElement>('input.answer');
    if (!input) throw new Error('No answer field');
    input.value = 'Honig ist süß';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click('Check');
    await click('Next');
    expect(el().querySelector('.score')?.textContent).toContain('1 / 1');
  });

  it('without a German voice shows recordings as text and leaves dictation out', async () => {
    speech.supported = false;
    store.add(LISTENING);
    store.add(DICTATION);
    await open();
    await click('Practise 1 now');
    expect(el().textContent).toContain('Einen Tee, bitte.');
  });

  it('says when the next practice is', async () => {
    store.add(GRAMMAR);
    store.answer(store.ofLevel('A1')[0].id, true, 'bin');
    await open();
    expect(find('Practise')).toBeUndefined();
    expect(el().textContent).toContain('Nothing to practise today');
    expect(el().textContent).toContain('tomorrow');
  });

  it('ends the practice when another learner takes over', async () => {
    store.add(GRAMMAR);
    store.use('u1');
    await open();
    await click('Practise 1 now');
    store.use(null);
    await fixture.whenStable();
    expect(el().textContent).not.toContain('Ich');
    expect(el().textContent).toContain('No mistakes yet');
  });

  it('stops the voice when leaving', async () => {
    await open();
    speech.stop.mockClear();
    fixture.destroy();
    expect(speech.stop).toHaveBeenCalled();
  });
});
