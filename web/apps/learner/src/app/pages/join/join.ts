import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import {
  AuthService,
  UserProfile,
  problemMessage,
} from '@deutsch-shikhi/shared/api';
import { CurrentLevel } from '../../data/current-level';
import { Icon } from '../../shared/icon';

type Mode = 'signup' | 'login';

export const GOALS = [
  { value: 'ausbildung', label: 'Ausbildung' },
  { value: 'university', label: 'University' },
  { value: 'work', label: 'Work visa' },
  { value: 'family', label: 'Family' },
  { value: 'exam', label: 'Exam only' },
] as const;

export const START_LEVELS = [
  { value: 'A1', label: 'A1 · Anfänger' },
  { value: 'A2', label: 'A2 · Grundstufe' },
] as const;

/** Sign-up and log-in, styled as a boarding pass. Open in log-in mode with ?mode=login. */
@Component({
  selector: 'ds-join',
  imports: [ReactiveFormsModule, RouterLink, Icon],
  templateUrl: './join.html',
  styleUrl: './join.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Join {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly currentLevel = inject(CurrentLevel);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Bound from the ?mode= query parameter; "login" opens the log-in tab. */
  readonly mode = input<string | undefined>();

  protected readonly tab = linkedSignal<Mode>(() =>
    this.mode() === 'login' ? 'login' : 'signup',
  );
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly user = this.auth.user;
  protected readonly goals = GOALS;
  protected readonly levels = START_LEVELS;

  protected readonly signupForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      [Validators.required, Validators.minLength(8), Validators.maxLength(128)],
    ],
    goal: ['ausbildung'],
    start: ['A1'],
  });

  protected readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected setMode(mode: Mode): void {
    this.tab.set(mode);
    this.error.set(null);
  }

  /** True when a field should show its error: the learner has left it or tried to submit. */
  protected invalid(control: AbstractControl): boolean {
    return control.invalid && control.touched;
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const form = this.tab() === 'signup' ? this.signupForm : this.loginForm;
    if (form.invalid) {
      form.markAllAsTouched();
      this.error.set(null);
      return;
    }

    if (this.tab() === 'signup') {
      this.send(this.register(), (user) =>
        this.currentLevel.choose(user.startLevel),
      );
    } else {
      this.send(this.login(), (user) =>
        this.currentLevel.startAt(user.startLevel),
      );
    }
  }

  protected logout(): void {
    this.auth.logout().subscribe();
  }

  private register(): Observable<UserProfile> {
    const value = this.signupForm.getRawValue();
    return this.auth.register({
      displayName: value.name.trim(),
      email: value.email.trim(),
      password: value.password,
      goal: value.goal,
      startLevel: value.start,
      preferredLanguage: 'bn',
    });
  }

  private login(): Observable<UserProfile> {
    const value = this.loginForm.getRawValue();
    return this.auth.login({
      email: value.email.trim(),
      password: value.password,
    });
  }

  private send(
    request: Observable<UserProfile>,
    done: (user: UserProfile) => void,
  ): void {
    this.pending.set(true);
    this.error.set(null);
    request.pipe(finalize(() => this.pending.set(false))).subscribe({
      next: (user) => {
        done(user);
        void this.router.navigate(['/dashboard']);
      },
      error: (error: unknown) => this.error.set(problemMessage(error)),
    });
  }
}
