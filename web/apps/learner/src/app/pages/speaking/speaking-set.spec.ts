import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { SpeakingSet } from '../../data/lessons';
import { Recorder, RecorderProblem } from '../../data/recorder';
import { Speech } from '../../data/speech';
import { SpeakingSetPage } from './speaking-set';

const text = (en: string) => ({ en, bn: en });
const de = (german: string) => ({ de: german, en: `(${german})`, bn: '…' });

const SET: SpeakingSet = {
  slug: 's1',
  level: 'A1',
  title: text('Questions'),
  summary: text('…'),
  part: 2,
  instruction: text('Ask and answer'),
  phrases: [de('Ich esse gern …'), de('Wann …?')],
  cards: [
    {
      task: text('Ask a question'),
      cues: ['Frühstück'],
      model: [de('Was isst du zum Frühstück?')],
      checks: [text('Used the word'), text('Verb second')],
    },
    {
      task: text('Answer the question'),
      partner: { voice: 'male', ...de('Trinken Sie Kaffee?') },
      model: [de('Ja, gern.'), de('Mit Milch.')],
      checks: [text('It fits'), text('Whole sentence')],
    },
  ],
};

describe('SpeakingSetPage', () => {
  const speech = {
    supported: true,
    speaking: signal(false),
    current: signal<number | null>(null),
    speak: vi.fn(),
    speakAll: vi.fn(),
    stop: vi.fn(),
  };
  const recorder = {
    supported: true,
    state: signal<'idle' | 'asking' | 'recording'>('idle'),
    seconds: signal(0),
    url: signal<string | null>(null),
    problem: signal<RecorderProblem | null>(null),
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  };
  let fixture: ComponentFixture<SpeakingSetPage>;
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
  async function tick(name: string) {
    const label = Array.from(el().querySelectorAll('.checks label')).find((l) =>
      l.textContent?.includes(name),
    );
    if (!label) throw new Error(`No check "${name}"`);
    label.querySelector('input')?.click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    speech.supported = true;
    recorder.supported = true;
    recorder.state.set('idle');
    recorder.url.set(null);
    recorder.problem.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Speech, useValue: speech },
      ],
    });
    TestBed.overrideComponent(SpeakingSetPage, {
      set: { providers: [{ provide: Recorder, useValue: recorder }] },
    });
  });

  async function open() {
    fixture = TestBed.createComponent(SpeakingSetPage);
    fixture.componentRef.setInput('code', 'A1');
    fixture.componentRef.setInput('slug', 's1');
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/content/levels/A1/speaking/s1')
      .flush(SET);
    await fixture.whenStable();
  }

  it('explains the part and says that recordings stay on the device', async () => {
    await open();
    expect(el().textContent).toContain('Teil 2');
    expect(el().textContent).toContain('Ich esse gern …');
    expect(el().textContent).toContain('never leave this device');
  });

  it('hides the model answer and the checks until the learner has answered', async () => {
    await open();
    await click('Start');
    expect(el().textContent).toContain('Card 1 of 2');
    expect(el().querySelector('.cues')?.textContent).toContain('Frühstück');
    expect(el().textContent).not.toContain('Was isst du zum Frühstück?');
    expect(find('Next card')).toBeUndefined();

    await click('Show a model answer');

    expect(el().textContent).toContain('Was isst du zum Frühstück?');
    expect(el().querySelectorAll('.checks input')).toHaveLength(2);
  });

  it('stops the voice before recording, so it is not in the recording', async () => {
    await open();
    await click('Start');
    speech.stop.mockClear();
    await click('Record');
    expect(speech.stop).toHaveBeenCalled();
    expect(recorder.start).toHaveBeenCalled();

    recorder.state.set('recording');
    await fixture.whenStable();
    await click('Stop');
    expect(recorder.stop).toHaveBeenCalled();

    recorder.state.set('idle');
    recorder.url.set('blob:1');
    await fixture.whenStable();
    expect(el().querySelector('audio')?.getAttribute('src')).toBe('blob:1');
  });

  it('plays the partner first and shows the words only when asked', async () => {
    await open();
    await click('Start');
    await click('Show a model answer');
    await click('Next card');
    expect(recorder.reset).toHaveBeenCalled();
    expect(el().textContent).not.toContain('Trinken Sie Kaffee?');

    await click('Play');
    expect(speech.speak).toHaveBeenCalledWith('Trinken Sie Kaffee?', 'male');
    await click('Show the text');
    expect(el().textContent).toContain('Trinken Sie Kaffee?');
  });

  it('records the ticked checks as the result and lists the others', async () => {
    await open();
    await click('Start');
    await click('Show a model answer');
    await tick('Used the word');
    await tick('Verb second');
    await click('Next card');
    await click('Show a model answer');
    await tick('It fits');
    await click('Finish');

    expect(el().querySelector('.score')?.textContent).toContain('3 / 4');
    expect(el().querySelector('.todo')?.textContent).toContain(
      'Whole sentence',
    );
    expect(el().querySelector('.todo')?.textContent).not.toContain('It fits');
    expect(
      TestBed.inject(LessonProgress).get(lessonKey('speaking', 'A1', 's1')),
    ).toMatchObject({ best: 3, total: 4 });

    await click('Practise again');
    await click('Show a model answer');
    expect(el().querySelectorAll('.checks input:checked')).toHaveLength(0);
  });

  it('can be used without a microphone or a German voice', async () => {
    recorder.supported = false;
    speech.supported = false;
    await open();
    await click('Start');
    expect(find('Record')).toBeUndefined();
    expect(el().textContent).toContain('Say your answer aloud');
    await click('Show a model answer');
    await click('Next card');
    expect(el().textContent).toContain('Trinken Sie Kaffee?');
  });

  it('says how to allow a blocked microphone', async () => {
    await open();
    await click('Start');
    recorder.problem.set('blocked');
    await fixture.whenStable();
    expect(el().querySelector('[role=alert]')?.textContent).toContain('Allow');
  });

  it('lets the learner go on while the browser waits for permission', async () => {
    await open();
    await click('Start');
    recorder.state.set('asking');
    await fixture.whenStable();
    expect(find('Show a model answer')?.disabled).toBe(false);

    recorder.state.set('recording');
    await fixture.whenStable();
    expect(find('Show a model answer')?.disabled).toBe(true);
  });

  it('stops the voice when leaving', async () => {
    await open();
    speech.stop.mockClear();
    fixture.destroy();
    expect(speech.stop).toHaveBeenCalled();
  });
});
