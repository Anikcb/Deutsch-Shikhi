import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** A recording stops by itself after this long, so a forgotten microphone does not stay on. */
export const MAX_SECONDS = 120;

/** blocked: not allowed; missing: no microphone; failed: anything else, e.g. used by another app. */
export type RecorderProblem = 'blocked' | 'missing' | 'failed';

/**
 * Records the learner's voice for them to play back. The recording lives in this page's memory
 * only: it is never uploaded or stored, and is gone after `reset` or when the page closes.
 * Provided by the page that uses it, so leaving the page turns the microphone off.
 */
@Injectable()
export class Recorder implements OnDestroy {
  readonly supported =
    isPlatformBrowser(inject(PLATFORM_ID)) &&
    // Missing on plain http (other than localhost) and in old browsers.
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined';

  readonly state = signal<'idle' | 'asking' | 'recording'>('idle');
  readonly seconds = signal(0);
  /** Object URL of the last recording. */
  readonly url = signal<string | null>(null);
  readonly problem = signal<RecorderProblem | null>(null);

  private run = 0;
  private active: MediaRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  async start(): Promise<void> {
    if (!this.supported || this.state() !== 'idle') return;
    const run = ++this.run;
    this.problem.set(null);
    this.state.set('asking');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (run === this.run) this.fail(problemOf(error));
      return;
    }
    // The learner may have moved on while the browser asked for permission.
    if (run !== this.run) return release(stream);

    try {
      this.record(stream, run);
    } catch {
      release(stream);
      this.fail('failed');
    }
  }

  stop(): void {
    if (this.active?.state === 'recording') this.active.stop();
  }

  /** Throws the recording away, also one that is still running. */
  reset(): void {
    this.run++;
    this.stop();
    this.active = null;
    clearInterval(this.timer);
    this.free();
    this.seconds.set(0);
    this.problem.set(null);
    this.state.set('idle');
  }

  ngOnDestroy(): void {
    this.reset();
  }

  private record(stream: MediaStream, run: number): void {
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    // Also called when the microphone is unplugged.
    recorder.onstop = () => {
      release(stream);
      if (run !== this.run) return;
      clearInterval(this.timer);
      this.active = null;
      const sound = new Blob(chunks, { type: recorder.mimeType });
      if (!sound.size) return this.fail('failed');
      this.url.set(URL.createObjectURL(sound));
      this.state.set('idle');
    };
    recorder.start();

    this.active = recorder;
    this.free();
    this.seconds.set(0);
    this.state.set('recording');
    this.timer = setInterval(() => {
      this.seconds.update((s) => s + 1);
      if (this.seconds() >= MAX_SECONDS) this.stop();
    }, 1000);
  }

  private fail(problem: RecorderProblem): void {
    this.problem.set(problem);
    this.state.set('idle');
  }

  private free(): void {
    const url = this.url();
    if (url) URL.revokeObjectURL(url);
    this.url.set(null);
  }
}

function release(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

function problemOf(error: unknown): RecorderProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
  return name === 'NotFoundError' ? 'missing' : 'failed';
}
