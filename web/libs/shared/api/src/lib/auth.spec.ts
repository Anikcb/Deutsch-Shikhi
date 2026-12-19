import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import {
  AUTH_URL,
  AuthResponse,
  AuthService,
  authInterceptor,
  problemMessage,
} from './auth';

const session = (token: string): AuthResponse => ({
  accessToken: token,
  expiresAt: '2030-01-01T00:00:00Z',
  user: {
    id: 'u1',
    email: 'rahim@example.com',
    displayName: 'Rahim',
    preferredLanguage: 'bn',
    goal: 'ausbildung',
    startLevel: 'A1',
    roles: ['learner'],
  },
});

describe('AuthService', () => {
  let auth: AuthService;
  let api: HttpClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    api = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function signIn(token = 'token-1'): Promise<void> {
    const done = firstValueFrom(
      auth.login({ email: 'rahim@example.com', password: 'secret123' }),
    );
    http.expectOne(`${AUTH_URL}/login`).flush(session(token));
    await done;
  }

  it('starts unknown and becomes signed in after login', async () => {
    expect(auth.status()).toBe('unknown');

    await signIn();

    expect(auth.status()).toBe('signed-in');
    expect(auth.user()?.displayName).toBe('Rahim');
  });

  it('is signed out when the refresh cookie is missing or expired', async () => {
    const result = firstValueFrom(auth.refresh());
    http
      .expectOne(`${AUTH_URL}/refresh`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(await result).toBe(false);
    expect(auth.status()).toBe('signed-out');
    expect(auth.logouts()).toBe(0);
  });

  it('keeps the learner signed in when a refresh fails because the server is busy', async () => {
    await signIn('old');

    const result = firstValueFrom(auth.refresh());
    http
      .expectOne(`${AUTH_URL}/refresh`)
      .flush(null, { status: 429, statusText: 'Too Many Requests' });

    expect(await result).toBe(false);
    expect(auth.status()).toBe('signed-in');
  });

  it('tries again when the server is unreachable at startup', () => {
    vi.useFakeTimers();
    try {
      auth.restore();
      http
        .expectOne(`${AUTH_URL}/refresh`)
        .flush(null, { status: 503, statusText: 'Unavailable' });
      expect(auth.status()).toBe('unreachable');

      vi.advanceTimersByTime(5_000);
      http.expectOne(`${AUTH_URL}/refresh`).flush(session('t'));
      expect(auth.status()).toBe('signed-in');

      vi.advanceTimersByTime(600_000); // No more tries once signed in.
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds the access token to API calls but not to auth calls', async () => {
    await signIn('token-1');

    api.get('/api/learning/info').subscribe();
    const call = http.expectOne('/api/learning/info');
    expect(call.request.headers.get('Authorization')).toBe('Bearer token-1');
    call.flush({});

    auth.logout().subscribe();
    const logout = http.expectOne(`${AUTH_URL}/logout`);
    expect(logout.request.headers.has('Authorization')).toBe(false);
    expect(auth.logouts()).toBe(0);
    logout.flush(null);
    expect(auth.status()).toBe('signed-out');
    expect(auth.logouts()).toBe(1);
  });

  it('refreshes once on 401 and repeats the call with the new token', async () => {
    await signIn('old');

    const result = firstValueFrom(api.get<{ ok: boolean }>('/api/identity/me'));
    http
      .expectOne('/api/identity/me')
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(`${AUTH_URL}/refresh`).flush(session('new'));
    const retry = http.expectOne('/api/identity/me');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new');
    retry.flush({ ok: true });

    expect(await result).toEqual({ ok: true });
  });

  it('shares one refresh between parallel callers', async () => {
    const first = firstValueFrom(auth.refresh());
    const second = firstValueFrom(auth.refresh());

    http.expectOne(`${AUTH_URL}/refresh`).flush(session('t'));

    expect(await Promise.all([first, second])).toEqual([true, true]);
  });

  it('waits for a refresh in another tab, so each tab sends the newest cookie', async () => {
    let otherTabDone = () => undefined as void;
    const otherTab = new Promise<void>((done) => (otherTabDone = done));
    const request = vi.fn(async (_name: string, work: () => Promise<unknown>) => {
      await otherTab;
      return work();
    });
    vi.stubGlobal('navigator', { locks: { request } });
    try {
      const result = firstValueFrom(auth.refresh());
      await Promise.resolve();
      http.expectNone(`${AUTH_URL}/refresh`);

      otherTabDone();
      await vi.waitFor(() =>
        http.expectOne(`${AUTH_URL}/refresh`).flush(session('t')),
      );

      expect(await result).toBe(true);
      expect(request).toHaveBeenCalledWith('ds-refresh', expect.any(Function));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('problemMessage', () => {
  it('prefers the first field error, then the detail', () => {
    const validation = new HttpErrorResponse({
      status: 400,
      error: { errors: { Password: ['Too short.'] }, detail: 'ignored' },
    });
    const conflict = new HttpErrorResponse({
      status: 409,
      error: { detail: 'An account with this email already exists.' },
    });

    expect(problemMessage(validation)).toBe('Too short.');
    expect(problemMessage(conflict)).toBe(
      'An account with this email already exists.',
    );
  });

  it('explains when the server cannot be reached', () => {
    expect(problemMessage(new HttpErrorResponse({ status: 0 }))).toContain(
      'not reachable',
    );
  });
});
