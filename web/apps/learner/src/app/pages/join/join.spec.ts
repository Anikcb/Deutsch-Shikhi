import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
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

  it('creates the account and opens the chosen level', async () => {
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

    expect(navigate).toHaveBeenCalledWith(['/levels', 'A1']);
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
