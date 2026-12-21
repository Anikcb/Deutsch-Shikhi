import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { AuthService, problemMessage } from '@deutsch-shikhi/shared/api';
import { DailyPlan } from '../../data/daily-plan';
import { findLevel } from '../../data/levels';
import {
  Correction,
  Feedback,
  PointStatus,
  POLL_MS,
  SCORE_NAMES,
  SchreibenApi,
  Submission,
  TaskDetail,
  isWaiting,
  taskUrl,
  wordCount,
} from '../../data/schreiben';

const POINT_LABEL: Record<PointStatus, { en: string; bn: string }> = {
  covered: { en: 'Covered', bn: 'আছে' },
  partly: { en: 'Partly', bn: 'আংশিক' },
  missing: { en: 'Missing', bn: 'নেই' },
};

const SEVERITY_LABEL: Record<Correction['severity'], string> = {
  meaning: 'Changes the meaning',
  error: 'Mistake',
  style: 'Style tip',
};

/**
 * One Schreiben task (/levels/A1/writing/a1-message-004): the situation and its points, a box to
 * write in, and the AI feedback once the model has checked the answer (usually under a minute;
 * the page asks every few seconds). Signed-in learners only, because answers are kept per learner.
 */
@Component({
  selector: 'ds-writing-task',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as lv) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', lv.code]">{{ lv.code }}</a> /
        <a [routerLink]="['/levels', lv.code, 'writing']">Writing</a>
      </nav>

      @if (task.isLoading()) {
        <p class="muted">Loading the task…</p>
      } @else if (task.error()) {
        <section class="card panel">
          <h1>This task could not be loaded</h1>
          <p class="muted">Check your connection and reload the page.</p>
          <a class="btn btn-accent" [routerLink]="['/levels', lv.code, 'writing']">All writing tasks</a>
        </section>
      } @else if (task.hasValue()) {
        @let t = task.value();
        <header class="page-head">
          <div>
            <span class="eyebrow">{{ t.level }} Writing · {{ t.kind === 'email' ? 'Email' : 'Message' }} ·
              {{ t.register === 'formal' ? 'formal (Sie)' : 'informal (du)' }}</span>
            <h1 lang="de">{{ t.situation.de }}</h1>
            <p class="muted">{{ t.situation.en }}</p>
            <p class="bn-display" lang="bn">{{ t.situation.bn }}</p>
          </div>
        </header>

        <section class="card panel">
          <h2>Write about these points</h2>
          <ol class="points">
            @for (point of t.points; track $index; let i = $index) {
              <li>
                <span class="point-text">
                  <strong lang="de">{{ point.de }}</strong>
                  <span class="muted">{{ point.en }}</span>
                  <span lang="bn">{{ point.bn }}</span>
                </span>
                @if (pointStatus(i); as status) {
                  <span class="chip point-status" [class]="status"
                    >{{ pointLabel(status).en }} · <span lang="bn">{{ pointLabel(status).bn }}</span></span
                  >
                }
              </li>
            }
          </ol>
        </section>

        <section class="card panel write">
          <label for="answer"><h2>Your text</h2></label>
          <textarea
            id="answer"
            lang="de"
            rows="9"
            spellcheck="false"
            [maxLength]="maxLength"
            [value]="answer()"
            [disabled]="waiting()"
            (input)="answer.set($any($event.target).value)"
            placeholder="Hallo …"
          ></textarea>
          <div class="under">
            <span class="count" [class.off]="outOfRange()"
              >{{ words() }} words · aim for {{ t.words.min }}–{{ t.words.max }}</span
            >
            @if (user()) {
              <button type="button" class="btn btn-accent send" [disabled]="!canSend()" (click)="send()">
                {{ sending() ? 'Sending…' : current() ? 'Check again' : 'Check my text' }}
              </button>
            } @else {
              <a class="btn btn-accent login" routerLink="/join" [queryParams]="{ mode: 'login' }"
                >Log in to get feedback</a
              >
            }
          </div>
          @if (error(); as message) {
            <p class="send-error" role="alert">{{ message }}</p>
          }
        </section>

        @if (waiting()) {
          <section class="card panel checking" role="status">
            <span class="spinner" aria-hidden="true"></span>
            <div>
              <strong>Checking your text…</strong>
              <p class="muted">This usually takes under a minute. You can stay on this page.</p>
            </div>
          </section>
        } @else if (current()?.status === 'failed') {
          <section class="card panel failed" role="status">
            <strong>No feedback this time</strong>
            <p class="muted">
              The feedback model could not check this text. Please send it again in a moment.
            </p>
          </section>
        }

        @if (feedback(); as fb) {
          <section class="card panel ai-warning" [class.strong]="current()?.problems?.length">
            <strong>AI feedback, not a teacher.</strong>
            It is usually helpful but can be wrong, especially the grammar rules in the explanations.
            @if (current()?.problems?.length) {
              This feedback did not pass all our checks, so trust it even less.
            }
            <span lang="bn">এটি এআই-এর মতামত, শিক্ষকের নয়; ভুল হতে পারে।</span>
          </section>

          @if (fb.summary || fb.praise) {
            <section class="card panel summary">
              @if (fb.summary; as summary) {
                <p>{{ summary.en }}</p>
                <p lang="bn">{{ summary.bn }}</p>
              }
              @if (fb.praise; as praise) {
                <p class="praise"><strong>Well done:</strong> {{ praise.en }} <span lang="bn">{{ praise.bn }}</span></p>
              }
            </section>
          }

          @if (fb.scores.length) {
            <section class="scores">
              @for (s of fb.scores; track s.id) {
                <div class="card score">
                  <span class="score-head"
                    ><strong>{{ s.en }}</strong> <span lang="bn">{{ s.bn }}</span>
                    <b class="value">{{ s.score }}/3</b></span
                  >
                  <span class="bar" aria-hidden="true"><i [style.width.%]="(s.score / 3) * 100"></i></span>
                  <span class="muted">{{ s.reason?.en }}</span>
                  <span lang="bn">{{ s.reason?.bn }}</span>
                </div>
              }
            </section>
          }

          <section class="card panel">
            <h2>Corrections</h2>
            @if (!fb.corrections.length) {
              <p class="muted">No mistakes found. Gut gemacht!</p>
            } @else {
              <ol class="corrections">
                @for (c of fb.corrections; track $index) {
                  <li class="correction" [class]="c.severity">
                    <span class="change" lang="de"><del>{{ c.original }}</del> → <ins>{{ c.corrected }}</ins></span>
                    <span class="chip">{{ severityLabel(c) }}</span>
                    <span>{{ c.explain?.en }}</span>
                    <span lang="bn">{{ c.explain?.bn }}</span>
                  </li>
                }
              </ol>
            }
          </section>

          @if (fb.correctedText) {
            <section class="card panel">
              <h2>Corrected text</h2>
              <p class="corrected" lang="de">{{ fb.correctedText }}</p>
            </section>
          }

          @if (fb.practice.length) {
            <section class="card panel">
              <h2>Practise next</h2>
              <div class="practice-links">
                @for (slug of fb.practice; track slug) {
                  <a class="btn practice" [routerLink]="['/levels', t.level, 'grammar', slug]">{{ slugTitle(slug) }}</a>
                }
              </div>
            </section>
          }
        }
      }
    } @else {
      <section class="card panel">
        <h1>Level not found</h1>
        <a routerLink="/levels" class="btn btn-accent">See all levels</a>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    h1 {
      font-size: clamp(1.4rem, 3vw, 2rem);
    }
    .panel h2 {
      margin: 0 0 10px;
      font-size: 1.1rem;
    }
    .points,
    .corrections {
      display: grid;
      gap: 12px;
      margin: 0;
      padding-left: 1.3em;
    }
    .points li {
      display: flex;
      gap: 12px;
      justify-content: space-between;
      align-items: start;
    }
    .point-text,
    .correction {
      display: grid;
      gap: 3px;
    }
    .point-status.covered {
      background: var(--green-soft, #dcefe1);
    }
    .point-status.partly {
      background: var(--gold-soft, #f6e7c1);
    }
    .point-status.missing {
      background: var(--red-soft, #f6d5d0);
    }
    .write {
      display: grid;
      gap: 10px;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 14px;
      border-radius: 12px;
      border: 1px solid var(--line, #ccc);
      background: var(--surface, transparent);
      color: inherit;
      font: inherit;
      font-size: 1.05rem;
      line-height: 1.6;
      resize: vertical;
    }
    .under {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .count.off {
      color: var(--accent, #b5651d);
    }
    .send-error {
      margin: 0;
      color: var(--red, #b3261e);
    }
    .checking {
      display: flex;
      gap: 14px;
      align-items: center;
    }
    .checking p,
    .failed p {
      margin: 4px 0 0;
    }
    .spinner {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 3px solid var(--line, #ccc);
      border-top-color: var(--accent, #b5651d);
      animation: spin 0.9s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .ai-warning {
      border-left: 4px solid var(--gold, #c99a2e);
    }
    .ai-warning.strong {
      border-left-color: var(--red, #b3261e);
    }
    .ai-warning span[lang='bn'] {
      display: block;
      margin-top: 4px;
    }
    .summary p {
      margin: 0 0 6px;
    }
    .scores {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }
    .score {
      display: grid;
      gap: 6px;
      padding: 14px 16px;
    }
    .score-head {
      display: flex;
      gap: 8px;
      align-items: baseline;
    }
    .value {
      margin-left: auto;
      font-family: var(--f-board);
      font-size: 1.3rem;
    }
    .bar {
      height: 6px;
      border-radius: 3px;
      background: var(--line, #ddd);
      overflow: hidden;
    }
    .bar i {
      display: block;
      height: 100%;
      background: var(--accent, #b5651d);
    }
    .change {
      font-size: 1.05rem;
    }
    del {
      color: var(--red, #b3261e);
    }
    ins {
      color: var(--green, #2e7d32);
      text-decoration: none;
      font-weight: 600;
    }
    .correction .chip {
      justify-self: start;
    }
    .correction.meaning .chip {
      background: var(--red-soft, #f6d5d0);
    }
    .corrected {
      white-space: pre-line;
      font-size: 1.05rem;
      line-height: 1.6;
      margin: 0;
    }
    .practice-links {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
  `,
})
export class WritingTaskPage {
  /** Bound from the route parameters. */
  readonly code = input<string>();
  readonly taskId = input<string>();

  private readonly api = inject(SchreibenApi);
  private readonly auth = inject(AuthService);
  private readonly plan = inject(DailyPlan);
  protected readonly user = this.auth.user;
  protected readonly maxLength = 2000;

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly task = httpResource<TaskDetail>(() => {
    const id = this.taskId();
    return this.level() && id ? taskUrl(id) : undefined;
  });

  protected readonly answer = signal('');
  protected readonly current = signal<Submission | null>(null);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly words = computed(() => wordCount(this.answer()));
  protected readonly waiting = computed(() => isWaiting(this.current()));
  /**
   * The feedback as the page shows it. The model sometimes leaves a part out (the server then lists
   * it in problems and the page shows the stronger warning), so every part is optional here.
   */
  protected readonly feedback = computed(() => {
    const s = this.current();
    const fb = s?.status === 'ready' ? (s.feedback as Partial<Feedback> | null) : null;
    if (!fb) return null;
    const scores = (fb.scores ?? {}) as Partial<Feedback['scores']>;
    return {
      points: Array.isArray(fb.points) ? fb.points : [],
      summary: fb.summary?.en ? fb.summary : null,
      praise: fb.praise?.en ? fb.praise : null,
      scores: SCORE_NAMES.flatMap((n) => {
        const score = scores[n.id];
        return typeof score?.score === 'number' ? [{ ...n, score: score.score, reason: score.reason }] : [];
      }),
      corrections: (Array.isArray(fb.corrections) ? fb.corrections : []).filter(
        (c): c is Correction => typeof c?.original === 'string' && typeof c?.corrected === 'string',
      ),
      correctedText: typeof fb.correctedText === 'string' ? fb.correctedText : '',
      practice: Array.isArray(fb.practice) ? fb.practice : [],
    };
  });
  protected readonly outOfRange = computed(() => {
    const t = this.task.hasValue() ? this.task.value() : undefined;
    return !!t && this.words() > 0 && (this.words() < t.words.min || this.words() > t.words.max);
  });
  protected readonly canSend = computed(
    () => !!this.user() && this.words() > 0 && !this.waiting() && !this.sending(),
  );

  private timer: ReturnType<typeof setTimeout> | undefined;
  private loadedFor: string | null = null;
  /** Fires on log-out: answers still on their way belong to the learner who left. */
  private readonly left = new Subject<void>();

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));

    // After a log-out the next person at this device must not see the text or its feedback.
    let seen = this.auth.logouts();
    effect(() => {
      const logouts = this.auth.logouts();
      if (logouts === seen) return;
      seen = logouts;
      untracked(() => this.clear());
    });

    // Once signed in (the session may be restored after the page opens), show the last answer to this task.
    effect(() => {
      const user = this.user();
      const taskId = this.taskId();
      if (!user || !taskId) return;
      const key = `${user.id}/${taskId}`;
      if (this.loadedFor === key) return;
      this.loadedFor = key;
      untracked(() =>
        this.api.forTask(taskId).pipe(takeUntil(this.left)).subscribe({
          next: (list) => {
            const last = list[0];
            if (!last || this.current()) return;
            this.current.set(last);
            // It may load after the learner has started to type: their new text stays.
            if (!this.answer()) this.answer.set(last.answer);
            if (isWaiting(last)) this.poll(last.id);
          },
          error: () => undefined, // The page still works without the history.
        }),
      );
    });
  }

  private clear(): void {
    clearTimeout(this.timer);
    this.left.next();
    this.loadedFor = null;
    this.answer.set('');
    this.current.set(null);
    this.sending.set(false);
    this.error.set(null);
  }

  protected send(): void {
    const taskId = this.taskId();
    if (!taskId || !this.canSend()) return;
    this.sending.set(true);
    this.error.set(null);
    this.api.submit(taskId, this.answer().trim()).pipe(takeUntil(this.left)).subscribe({
      next: (submission) => {
        this.sending.set(false);
        this.current.set(submission);
        const level = this.level();
        if (level) this.plan.count(`writing:${level.code}`);
        this.poll(submission.id);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        this.error.set(problemMessage(error));
      },
    });
  }

  /** The model's status for task point i, if it gave a known one. */
  protected pointStatus(i: number): PointStatus | null {
    const status = this.feedback()?.points[i];
    return status && status in POINT_LABEL ? status : null;
  }

  protected pointLabel(status: PointStatus) {
    return POINT_LABEL[status];
  }

  protected severityLabel(c: Correction): string {
    return SEVERITY_LABEL[c.severity] ?? c.severity;
  }

  /** separable-verbs → Separable verbs */
  protected slugTitle(slug: string): string {
    const words = slug.replace(/-/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  /** Asks every few seconds until the feedback is ready or has failed; a network error just waits for the next turn. */
  private poll(id: string): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.api.get(id).pipe(takeUntil(this.left)).subscribe({
        next: (submission) => {
          this.current.set(submission);
          if (isWaiting(submission)) this.poll(id);
        },
        error: () => this.poll(id),
      });
    }, POLL_MS);
  }
}
