import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AuthService,
  AuthStatus,
  UserProfile,
} from '@deutsch-shikhi/shared/api';
import { AccountSync } from '../../data/account-sync';
import { DailyPlan, dayKey } from '../../data/daily-plan';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import { LessonKind } from '../../data/lessons';
import { Mistakes } from '../../data/mistakes';
import { Speech } from '../../data/speech';
import { DAY } from '../../data/srs';
import { PlanCard } from './plan-card';

const KINDS: LessonKind[] = ['grammar', 'reading', 'listening', 'speaking'];

describe('PlanCard', () => {
  const user = signal<UserProfile | null>(null);
  const known = signal(true);
  let fixture: ComponentFixture<PlanCard>;
  let http: HttpTestingController;
  let plan: DailyPlan;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent?.replace(/\s+/g, ' ') ?? '';
  const rows = () => Array.from(el().querySelectorAll<HTMLElement>('.step'));
  const button = (name: string) => {
    const found = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    );
    if (!found) throw new Error(`No button "${name}"`);
    return found;
  };

  beforeEach(() => {
    localStorage.clear();
    user.set(null);
    known.set(true);
    const status = computed<AuthStatus>(() =>
      user() ? 'signed-in' : known() ? 'signed-out' : 'unknown',
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user, status } },
        {
          provide: AccountSync,
          useValue: { ready: computed(() => status() !== 'unknown') },
        },
        { provide: Speech, useValue: { supported: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    plan = TestBed.inject(DailyPlan);
  });

  afterEach(() => http.verify());

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(PlanCard);
    TestBed.tick();
  }
  async function lessons(kinds = KINDS, level = 'A1', count = 2) {
    for (const kind of kinds)
      http.expectOne(`/api/content/levels/${level}/${kind}`).flush(
        Array.from({ length: count }, (_, i) => ({
          slug: `${kind}-${i + 1}`,
          level,
          title: { en: `${kind} lesson ${i + 1}`, bn: '…' },
          summary: { en: '', bn: '' },
          exercises: 5,
        })),
      );
    await fixture.whenStable();
  }
  function choose(selector: string, value: string): void {
    const field = el().querySelector<HTMLInputElement>(selector);
    if (!field) throw new Error(`No field ${selector}`);
    field.value = value;
    field.dispatchEvent(new Event('change'));
  }

  it('asks for level, time and exam date, then makes the plan', async () => {
    await open();
    await fixture.whenStable();
    expect(
      Array.from(el().querySelectorAll('[name=level] option')).map((o) =>
        o.textContent?.trim(),
      ),
    ).toEqual(['A1', 'A2', 'B1']);
    choose('[name=minutes]', '20');
    const exam = dayKey(Date.now() + 40 * DAY);
    choose('[name=exam]', exam);
    button('Make my plan').click();
    TestBed.tick();
    await lessons();

    expect(plan.settings()).toEqual({
      level: 'A1',
      minutes: 20,
      examDate: exam,
    });
    expect(text()).toContain('40 days until your exam');
    expect(text()).toContain('8 lessons left');
    expect(
      rows().map((r) => r.querySelector('a')?.getAttribute('href')),
    ).toEqual([
      '/levels/A1/flashcards',
      '/levels/A1/grammar/grammar-1',
      '/levels/A1/articles',
    ]);
  });

  it('ticks work off and keeps the list for the day', async () => {
    plan.configure({ level: 'A1', minutes: 20, examDate: null });
    await open();
    await lessons();
    expect(text()).toContain('0 of 3 done');

    TestBed.inject(LessonProgress).record(
      lessonKey('grammar', 'A1', 'grammar-1'),
      4,
      5,
    );
    for (let i = 0; i < 4; i++) plan.count('cards:A1');
    await fixture.whenStable();
    expect(text()).toContain('1 of 3 done');
    expect(rows()[1].classList).toContain('done');
    expect(rows()[1].textContent).toContain('grammar lesson 1');
    expect(rows()[0].textContent).toContain('4 of 10');

    for (let i = 0; i < 6; i++) plan.count('cards:A1');
    plan.count('articles:A1');
    await fixture.whenStable();
    expect(text()).toContain('Done for today');
  });

  it('counts the mistakes as done when none is waiting any more', async () => {
    const mistakes = TestBed.inject(Mistakes);
    mistakes.add({
      source: 'articles',
      level: 'A1',
      yours: 'der',
      task: {
        type: 'fill',
        prompt: '___ Haus',
        answers: ['das'],
        explain: { en: '', bn: '' },
      },
    });
    plan.configure({ level: 'A1', minutes: 20, examDate: null });
    await open();
    await lessons();
    const row = () => rows().find((r) => r.textContent?.includes('mistake'));
    expect(row()?.classList).not.toContain('done');
    mistakes.remove(mistakes.ofLevel('A1')[0].id);
    await fixture.whenStable();
    expect(row()?.classList).toContain('done');
  });

  it('waits for the sign-in check, so writing is planned only with an account', async () => {
    known.set(false);
    plan.configure({ level: 'A1', minutes: 45, examDate: null });
    await open();
    await lessons();
    expect(plan.items()).toBeNull();
    user.set({ id: 'u1', displayName: 'Rahim' } as UserProfile);
    await fixture.whenStable();
    expect(plan.items()?.map((i) => i.kind)).toContain('writing');
  });

  it('loads only what the level has', async () => {
    plan.configure({ level: 'B1', minutes: 20, examDate: null });
    await open();
    await lessons(['reading'], 'B1');
    expect(rows().length).toBeGreaterThan(1);
  });

  it('still helps when lessons cannot be loaded, without fixing that list', async () => {
    plan.configure({ level: 'B1', minutes: 20, examDate: null });
    await open();
    http
      .expectOne('/api/content/levels/B1/reading')
      .flush(null, { status: 404, statusText: 'Not found' });
    await fixture.whenStable();
    expect(text()).toContain('Some lessons could not be loaded');
    expect(rows()[0].textContent).toContain('words');
    expect(plan.items()).toBeNull();
  });

  it('says so when the time is too short, and when the exam is over', async () => {
    plan.configure({
      level: 'A1',
      minutes: 20,
      examDate: dayKey(Date.now() + 4 * DAY),
    });
    await open();
    await lessons();
    expect(text()).toMatch(/With \d+ minutes a day you can finish them/);

    plan.configure({
      level: 'A1',
      minutes: 20,
      examDate: dayKey(Date.now() - 2 * DAY),
    });
    await fixture.whenStable();
    expect(text()).toContain('Your exam date has passed');
  });

  it('can be changed and removed', async () => {
    plan.configure({ level: 'A1', minutes: 20, examDate: null });
    await open();
    await lessons();
    button('Change').click();
    await fixture.whenStable();
    expect(el().querySelector<HTMLSelectElement>('[name=minutes]')?.value).toBe(
      '20',
    );
    choose('[name=minutes]', '45');
    button('Save').click();
    await fixture.whenStable();
    expect(plan.settings()?.minutes).toBe(45);

    button('Change').click();
    await fixture.whenStable();
    button('Remove the plan').click();
    await fixture.whenStable();
    expect(plan.settings()).toBeNull();
    expect(text()).toContain('Make my plan');
  });
});
