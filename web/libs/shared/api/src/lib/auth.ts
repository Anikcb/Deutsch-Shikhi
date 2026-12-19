import {
  HttpClient,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import {
  EnvironmentProviders,
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  Observable,
  catchError,
  defer,
  finalize,
  firstValueFrom,
  from,
  map,
  of,
  shareReplay,
  switchMap,
  throwError,
} from 'rxjs';

/** Account endpoints of the Identity service; the refresh cookie is scoped to this path. */
export const AUTH_URL = '/api/identity/auth';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  preferredLanguage: 'bn' | 'en';
  goal: string | null;
  startLevel: string;
  roles: string[];
}

export interface AuthResponse {
  accessToken: string;
  expiresAt: string;
  user: UserProfile;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
  preferredLanguage?: 'bn' | 'en';
  goal?: string | null;
  startLevel?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/**
 * "unknown" until the first refresh attempt has answered; "unreachable" when it could not be
 * answered (server down or too busy), so nobody knows yet whether the learner is signed in.
 */
export type AuthStatus = 'unknown' | 'unreachable' | 'signed-in' | 'signed-out';

/** Waits between tries to restore the session while the server is unreachable; the last one repeats. */
const RESTORE_RETRY_MS = [5_000, 15_000, 30_000, 60_000];

/** Only the server saying so ends a session; a network error, 429 or 5xx says nothing about it. */
const isRejected = (error: unknown) =>
  error instanceof HttpErrorResponse &&
  (error.status === 401 || error.status === 403);

/**
 * Runs the request while no other tab of this browser runs one: the next tab then sends the
 * cookie this one received. Browsers without Web Locks just send it.
 */
function oneTabAtATime<T>(send: () => Observable<T>): Observable<T> {
  return defer(() =>
    typeof navigator !== 'undefined' && navigator.locks
      ? from(
          navigator.locks.request('ds-refresh', () => firstValueFrom(send())),
        )
      : send(),
  );
}

/**
 * The signed-in learner. The access token lives only in memory (never localStorage, where
 * any injected script could read it); the refresh token is an HttpOnly cookie the browser
 * sends to /api/identity/auth by itself, so a page reload signs back in through refresh().
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = signal<AuthResponse | null>(null);
  private readonly checked = signal(false);
  private readonly failed = signal(false);
  private refreshing: Observable<boolean> | null = null;

  /** Counts log-outs the learner asked for (an expired session is not one), so pages can clear private text. */
  readonly logouts = signal(0);

  readonly user = computed(() => this.session()?.user ?? null);
  readonly status = computed<AuthStatus>(() =>
    this.session()
      ? 'signed-in'
      : this.checked()
        ? 'signed-out'
        : this.failed()
          ? 'unreachable'
          : 'unknown',
  );

  accessToken(): string | null {
    return this.session()?.accessToken ?? null;
  }

  register(request: RegisterRequest): Observable<UserProfile> {
    return this.http
      .post<AuthResponse>(`${AUTH_URL}/register`, request)
      .pipe(map((response) => this.start(response)));
  }

  login(request: LoginRequest): Observable<UserProfile> {
    return this.http
      .post<AuthResponse>(`${AUTH_URL}/login`, request)
      .pipe(map((response) => this.start(response)));
  }

  /**
   * Swaps the refresh cookie for a new access token. Calls made while one is in flight share
   * it: the server accepts each refresh token once, so two parallel refreshes would end the session.
   * Other tabs share the cookie too, so they take turns.
   */
  refresh(): Observable<boolean> {
    this.refreshing ??= oneTabAtATime(() =>
      this.http.post<AuthResponse>(`${AUTH_URL}/refresh`, null),
    ).pipe(
      map((response) => {
        this.start(response);
        return true;
      }),
      catchError((error: unknown) => {
        if (isRejected(error)) this.end();
        else this.failed.set(true);
        return of(false);
      }),
      finalize(() => (this.refreshing = null)),
      shareReplay(1),
    );
    return this.refreshing;
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${AUTH_URL}/logout`, null).pipe(
      catchError(() => of(undefined)),
      map(() => undefined),
      finalize(() => {
        this.end();
        this.logouts.update((n) => n + 1);
      }),
    );
  }

  /**
   * Signs back in after a page load if the refresh cookie is still valid. While the server is
   * unreachable it keeps trying, less and less often.
   */
  restore(attempt = 0): void {
    if (this.session() || this.checked()) return;
    this.refresh().subscribe(() => {
      if (this.status() !== 'unreachable') return;
      const wait =
        RESTORE_RETRY_MS[Math.min(attempt, RESTORE_RETRY_MS.length - 1)];
      setTimeout(() => this.restore(attempt + 1), wait);
    });
  }

  private start(response: AuthResponse): UserProfile {
    this.session.set(response);
    this.checked.set(true);
    return response.user;
  }

  private end(): void {
    this.session.set(null);
    this.checked.set(true);
  }
}

const withToken = (request: HttpRequest<unknown>, token: string | null) =>
  token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

/**
 * Adds the access token to API calls. When a call comes back 401 (the token expired),
 * it refreshes once and repeats the call with the new token.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/') || request.url.startsWith(AUTH_URL)) {
    return next(request);
  }

  const auth = inject(AuthService);
  const token = auth.accessToken();

  return next(withToken(request, token)).pipe(
    catchError((error: unknown) => {
      if (
        !token ||
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401
      ) {
        return throwError(() => error);
      }
      return auth
        .refresh()
        .pipe(
          switchMap((ok) =>
            ok
              ? next(withToken(request, auth.accessToken()))
              : throwError(() => error),
          ),
        );
    }),
  );
};

/** Restores the session in the browser at startup (not during server rendering). */
export function provideAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      if (isPlatformBrowser(inject(PLATFORM_ID))) {
        inject(AuthService).restore();
      }
    }),
  ]);
}

/** A sentence for the learner from an API error (RFC 9457 problem details when present). */
export function problemMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const problem = error.error as {
      detail?: string;
      errors?: Record<string, string[]>;
    } | null;
    const firstFieldError = problem?.errors
      ? Object.values(problem.errors).flat()[0]
      : undefined;
    if (firstFieldError) return firstFieldError;
    if (problem?.detail) return problem.detail;
    if (error.status === 429)
      return 'Too many attempts. Please wait a minute and try again.';
    if (error.status === 0 || error.status >= 500)
      return 'The server is not reachable right now. Please try again in a moment.';
  }
  return 'Something went wrong. Please try again.';
}
