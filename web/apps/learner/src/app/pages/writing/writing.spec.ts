import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService, UserProfile } from '@deutsch-shikhi/shared/api';
import { DailyPlan } from '../../data/daily-plan';
import {
  Feedback,
  Submission,
  SUBMISSIONS_URL,
  TaskDetail,
  TaskSummary,
  tasksUrl,
  taskUrl,
  wordCount,
} from '../../data/schreiben';
import { WritingListPage } from './writing-list';
import { WritingTaskPage } from './writing-task';

const text = (en: string) => ({ de: `${en} (de)`, en, bn: `${en} (bn)` });

const SUMMARIES: TaskSummary[] = [
  {
    id: 'a1-message-004',
    level: 'A1',
    kind: 'message',
    register: 'informal',
    situation: text('Your bus is late. Write Mia a message.'),
    pointCount: 2,
    words: { min: 20, max: 40 },
  },
  {
    id: 'a1-message-005',
    level: 'A1',
    kind: 'message',
    register: 'formal',
    situation: text('You are ill. Write to your teacher.'),
    pointCount: 3,
    words: { min: 20, max: 40 },
  },
];

const TASK: TaskDetail = {
  ...SUMMARIES[0],
  points: [text('Say that you will be late.'), text('Say when you will be there.')],
};

const FEEDBACK: Feedback = {
  version: 1,
  points: ['covered', 'partly'],
  scores: {
    task: { score: 2, reason: { en: 'One point only partly.', bn: 'একটি বিষয় আংশিক।' } },
    coherence: { score: 3, reason: { en: 'Clear order.', bn: 'পরিষ্কার ক্রম।' } },
    vocabulary: { score: 2, reason: { en: 'Simple words.', bn: 'সহজ শব্দ।' } },
    accuracy: { score: 2, reason: { en: 'One mistake.', bn: 'একটি ভুল।' } },
  },
  corrections: [
    {
      original: 'ich komme später an um',
      corrected: 'ich komme um',
      type: 'word-choice',
      severity: 'error',
      explain: { en: 'Say ich komme um 19:20.', bn: 'বলুন ich komme um 19:20।' },
    },
  ],
  correctedText: 'Hallo Mia, ich komme um 19:20.',
  praise: { en: 'Good greeting.', bn: 'ভালো সম্ভাষণ।' },
  summary: { en: 'Nearly there.', bn: 'প্রায় হয়ে গেছে।' },
  practice: ['separable-verbs'],
};

const ANSWER = 'Hallo Mia, ich komme später an um 19:20.';

const submission = (over: Partial<Submission> = {}): Submission => ({
  id: 's1',
  taskId: 'a1-message-004',
  answer: ANSWER,
  status: 'pending',
  feedback: null,
  problems: [],
  createdAt: '2026-12-09T10:00:00Z',
  completedAt: null,
  ...over,
});

const USER: UserProfile = { id: 'u1', email: 'r@example.test', displayName: 'Rahim' } as UserProfile;

const currentUser = signal<UserProfile | null>(null);
const logouts = signal(0);

function setUp(user: UserProfile | null) {
  currentUser.set(user);
  logouts.set(0);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'levels/:code/writing', component: WritingListPage },
          { path: 'levels/:code/writing/:taskId', component: WritingTaskPage },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { user: currentUser, logouts } },
    ],
  });
  return TestBed.inject(HttpTestingController);
}

describe('wordCount', () => {
  it('counts words separated by spaces and line breaks', () => {
    expect(wordCount('  Hallo Mia,\nich komme  später. ')).toBe(5);
    expect(wordCount('   ')).toBe(0);
  });
});

describe('WritingListPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("lists the level's writing tasks with their situation in Bengali", async () => {
    const http = setUp(null);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/levels/a1/writing', WritingListPage);

    http.expectOne(tasksUrl('A1')).flush(SUMMARIES);
    harness.detectChanges();
    await harness.fixture.whenStable();
    const el = harness.routeNativeElement as HTMLElement;

    const links = Array.from(el.querySelectorAll('a.task')).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/levels/A1/writing/a1-message-004', '/levels/A1/writing/a1-message-005']);
    expect(el.textContent).toContain('Your bus is late. Write Mia a message. (bn)');
    expect(el.textContent).toContain('20–40 words');
  });

  it('says when tasks could not be loaded', async () => {
    const http = setUp(null);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/levels/A1/writing', WritingListPage);

    http.expectOne(tasksUrl('A1')).flush('down', { status: 503, statusText: 'Down' });
    harness.detectChanges();
    await harness.fixture.whenStable();

    expect((harness.routeNativeElement as HTMLElement).textContent).toContain(
      'Writing tasks could not be loaded',
    );
  });
});

describe('WritingTaskPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  async function open(user: UserProfile | null, previous: Submission[] = []) {
    const http = setUp(user);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/levels/A1/writing/a1-message-004', WritingTaskPage);
    http.expectOne(taskUrl('a1-message-004')).flush(TASK);
    if (user) {
      http.expectOne(`${SUBMISSIONS_URL}?taskId=a1-message-004`).flush(previous);
    }
    harness.detectChanges();
    await harness.fixture.whenStable();
    return { http, harness, el: harness.routeNativeElement as HTMLElement };
  }

  function type(el: HTMLElement, value: string) {
    const box = el.querySelector('textarea') as HTMLTextAreaElement;
    box.value = value;
    box.dispatchEvent(new Event('input'));
  }

  it('shows the situation and points in German, English and Bengali', async () => {
    const { el } = await open(null);

    expect(el.querySelector('h1')?.textContent).toContain('Your bus is late. Write Mia a message. (de)');
    const points = Array.from(el.querySelectorAll('.points li')).map((li) => li.textContent ?? '');
    expect(points).toHaveLength(2);
    expect(points[0]).toContain('Say that you will be late. (de)');
    expect(points[0]).toContain('Say that you will be late. (bn)');
  });

  it('asks a signed-out learner to log in before sending', async () => {
    const { el } = await open(null);

    expect(el.querySelector('button.send')).toBeNull();
    expect(el.querySelector('a.login')?.getAttribute('href')).toBe('/join?mode=login');
  });

  it('counts words while typing and sends only a non-empty answer', async () => {
    const { el, harness } = await open(USER);
    const send = el.querySelector('button.send') as HTMLButtonElement;

    expect(send.disabled).toBe(true);
    type(el, ANSWER);
    harness.detectChanges();

    expect(el.querySelector('.count')?.textContent).toContain('8 words');
    expect(el.querySelector('.count')?.textContent).toContain('20–40');
    expect(send.disabled).toBe(false);
  });

  it('sends the answer, waits while it is checked, then shows the feedback with a warning', async () => {
    const { el, harness, http } = await open(USER);
    vi.useFakeTimers(); // After the page has opened: the router needs real timers.
    type(el, ANSWER);
    harness.detectChanges();
    (el.querySelector('button.send') as HTMLButtonElement).click();

    const post = http.expectOne(SUBMISSIONS_URL);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ taskId: 'a1-message-004', answer: ANSWER });
    post.flush(submission());
    harness.detectChanges();
    expect(el.querySelector('.checking')?.textContent).toContain('Checking your text');
    expect(TestBed.inject(DailyPlan).done('writing:A1')).toBe(1);

    await vi.advanceTimersByTimeAsync(3000);
    http.expectOne(`${SUBMISSIONS_URL}/s1`).flush(submission({ status: 'working' }));
    await vi.advanceTimersByTimeAsync(3000);
    http.expectOne(`${SUBMISSIONS_URL}/s1`).flush(
      submission({ status: 'ready', feedback: FEEDBACK, completedAt: '2026-12-09T10:00:40Z' }),
    );
    harness.detectChanges();

    expect(el.querySelector('.checking')).toBeNull();
    expect(el.querySelector('.ai-warning')?.textContent).toContain('AI feedback');
    const correction = el.querySelector('.correction') as HTMLElement;
    expect(correction.querySelector('del')?.textContent).toBe('ich komme später an um');
    expect(correction.querySelector('ins')?.textContent).toBe('ich komme um');
    expect(correction.textContent).toContain('বলুন ich komme um 19:20।');
    expect(el.querySelector('.corrected')?.textContent).toContain('Hallo Mia, ich komme um 19:20.');
    const scores = Array.from(el.querySelectorAll('.score')).map((s) => s.textContent ?? '');
    expect(scores[0]).toContain('Task');
    expect(scores[0]).toContain('2/3');
    expect(el.querySelector('.point-status.partly')).not.toBeNull();
    expect(el.querySelector('a.practice')?.getAttribute('href')).toBe('/levels/A1/grammar/separable-verbs');
    await vi.advanceTimersByTimeAsync(10000);  // No more polling once ready.
  });

  it('shows the last answer and its feedback when the page is opened again', async () => {
    const { el } = await open(USER, [submission({ status: 'ready', feedback: FEEDBACK })]);

    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe(ANSWER);
    expect(el.querySelector('.correction')).not.toBeNull();
  });

  it('still shows the corrections when the model left parts of the feedback out', async () => {
    const partial = { ...FEEDBACK } as Partial<Feedback>;
    delete partial.summary;
    delete partial.practice;
    partial.scores = { task: FEEDBACK.scores.task } as Feedback['scores'];
    const { el } = await open(USER, [
      submission({
        status: 'ready',
        feedback: partial as Feedback,
        problems: ["schema: (top): 'summary' is a required property"],
      }),
    ]);

    expect(el.querySelector('.ai-warning.strong')).not.toBeNull();
    expect(el.querySelector('.correction ins')?.textContent).toBe('ich komme um');
    expect(el.querySelector('.send-error')).toBeNull(); // A correction's severity class is not the error message.
    expect(el.querySelectorAll('.score')).toHaveLength(1);
    expect(el.querySelector('.praise')?.textContent).toContain('Good greeting.');
    expect(el.querySelector('.corrected')?.textContent).toContain('Hallo Mia');
  });

  it('clears the text and its feedback when the learner logs out', async () => {
    const { el, harness } = await open(USER, [submission({ status: 'ready', feedback: FEEDBACK })]);
    expect(el.querySelector('.correction')).not.toBeNull();

    logouts.set(1);
    currentUser.set(null);
    harness.detectChanges();
    await harness.fixture.whenStable();

    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('');
    expect(el.querySelector('.ai-warning')).toBeNull();
    expect(el.querySelector('.correction')).toBeNull();
  });

  it('keeps the text when the session only expired', async () => {
    const { el, harness } = await open(USER);
    type(el, 'Mein Entwurf');

    currentUser.set(null);
    harness.detectChanges();
    await harness.fixture.whenStable();

    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Mein Entwurf');
  });

  it('does not replace what the learner is typing when the last answer loads late', async () => {
    const http = setUp(USER);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/levels/A1/writing/a1-message-004', WritingTaskPage);
    http.expectOne(taskUrl('a1-message-004')).flush(TASK);
    harness.detectChanges();
    await harness.fixture.whenStable();
    const el = harness.routeNativeElement as HTMLElement;
    type(el, 'Mein neuer Entwurf');

    http
      .expectOne(`${SUBMISSIONS_URL}?taskId=a1-message-004`)
      .flush([submission({ status: 'ready', feedback: FEEDBACK })]);
    harness.detectChanges();

    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Mein neuer Entwurf');
  });

  it('lets the learner send again when no feedback could be made', async () => {
    const { el } = await open(USER, [submission({ status: 'failed' })]);

    expect(el.textContent).toContain('No feedback this time');
    expect((el.querySelector('button.send') as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the server message when sending is refused', async () => {
    const { el, harness, http } = await open(USER);
    type(el, ANSWER);
    harness.detectChanges();
    (el.querySelector('button.send') as HTMLButtonElement).click();

    http.expectOne(SUBMISSIONS_URL).flush(
      { detail: 'At most 10 answers a day.' },
      { status: 429, statusText: 'Too Many Requests' },
    );
    harness.detectChanges();

    expect(el.querySelector('.send-error')?.textContent).toContain('At most 10 answers a day.');
  });
});
