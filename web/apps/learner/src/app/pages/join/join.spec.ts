import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { CurrentLevel } from '../../data/current-level';
import { Join } from './join';

const fill = (root: HTMLElement, selector: string, value: string) => {
  const field = root.querySelector<HTMLInputElement>(selector);
  if (!field) throw new Error(`No field ${selector}`);
  field.value = value;
  field.dispatchEvent(new Event('input'));
};

describe('Join', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('opens the log-in tab from ?mode=login', async () => {
    const fixture = TestBed.createComponent(Join);
    fixture.componentRef.setInput('mode', 'login');
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('h1')?.textContent).toContain('Welcome back');
    expect(root.querySelector('#login-email')).not.toBeNull();
  });

  it('shows field errors instead of sending an incomplete sign-up', async () => {
    const fixture = TestBed.createComponent(Join);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(root.querySelectorAll('.field-error').length).toBe(3);
    http.expectNone('/api/identity/auth/register');
  });

  it('creates the account and opens the dashboard', async () => {
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    const fixture = TestBed.createComponent(Join);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    fill(root, '#name', 'Rahim Uddin');
    fill(root, '#email', 'rahim@example.com');
    fill(root, '#password', 'sicher-lernen');
    root.querySelector('form')?.dispatchEvent(new Event('submit'));

    const request = http.expectOne('/api/identity/auth/register');
    expect(request.request.body).toMatchObject({
      displayName: 'Rahim Uddin',
      email: 'rahim@example.com',
      goal: 'ausbildung',
      startLevel: 'A1',
    });
    request.flush({
      accessToken: 't',
      expiresAt: '2030-01-01T00:00:00Z',
      user: {
        id: 'u1',
        email: 'rahim@example.com',
        displayName: 'Rahim Uddin',
        preferredLanguage: 'bn',
        goal: 'ausbildung',
        startLevel: 'A1',
        roles: ['learner'],
      },
    });

    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  const account = (startLevel: string) => ({
    accessToken: 't',
    expiresAt: '2030-01-01T00:00:00Z',
    user: {
      id: 'u1',
      email: 'rahim@example.com',
      displayName: 'Rahim Uddin',
      preferredLanguage: 'bn',
      goal: 'ausbildung',
      startLevel,
      roles: ['learner'],
    },
  });

  it('opens the level chosen at sign-up, even after looking at another one', async () => {
    localStorage.setItem('ds.level.v1', 'A1');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Join);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    fill(root, '#name', 'Rahim Uddin');
    fill(root, '#email', 'rahim@example.com');
    fill(root, '#password', 'sicher-lernen');

    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    http.expectOne('/api/identity/auth/register').flush(account('A2'));

    expect(TestBed.inject(CurrentLevel).code()).toBe('A2');
    expect(localStorage.getItem('ds.level.v1')).toBe('A2');
  });

  async function logIn(): Promise<string> {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Join);
    fixture.componentRef.setInput('mode', 'login');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    fill(root, '#login-email', 'rahim@example.com');
    fill(root, 'input[type=password]', 'sicher-lernen');
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    http.expectOne('/api/identity/auth/login').flush(account('A2'));
    return TestBed.inject(CurrentLevel).code();
  }

  it("opens the account's start level after logging in on a new device", async () => {
    expect(await logIn()).toBe('A2');
  });

  it('keeps the level the learner was last in when they log in again', async () => {
    localStorage.setItem('ds.level.v1', 'B1');

    expect(await logIn()).toBe('B1');
  });

  it('shows the server message when the email is taken', async () => {
    const fixture = TestBed.createComponent(Join);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    fill(root, '#name', 'Rahim Uddin');
    fill(root, '#email', 'rahim@example.com');
    fill(root, '#password', 'sicher-lernen');
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    http
      .expectOne('/api/identity/auth/register')
      .flush(
        { detail: 'An account with this email already exists. Log in instead.' },
        { status: 409, statusText: 'Conflict' },
      );
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'already exists',
    );
  });
});
