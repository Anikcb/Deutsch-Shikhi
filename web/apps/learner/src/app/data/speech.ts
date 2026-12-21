import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type VoiceKind = 'female' | 'male';

export interface SpokenLine {
  text: string;
  voice?: VoiceKind;
}

// Common German system voices on macOS/iOS, Windows, Android and Chrome.
const FEMALE =
  /anna|petra|helena|katja|hedda|marlene|vicki|sabine|flo|grandma|sandy|shelley|female|weiblich|google deutsch/i;
const MALE =
  /markus|yannick|conrad|hans|stefan|daniel|eddy|reed|rocko|grandpa|\bmale|männlich/i;

/**
 * Reads German aloud with the browser's own speech synthesis (no audio files needed).
 * Dialogues use a different voice per speaker where the device has several German voices,
 * otherwise one voice at a higher or lower pitch.
 */
@Injectable({ providedIn: 'root' })
export class Speech {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly supported =
    this.browser &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window;

  /** True while something is being read. */
  readonly speaking = signal(false);
  /** Index of the line being read, for highlighting. */
  readonly current = signal<number | null>(null);

  private voices: SpeechSynthesisVoice[] = [];
  private run = 0;

  constructor() {
    if (!this.supported) return;
    const load = () => {
      this.voices = speechSynthesis
        .getVoices()
        .filter((v) => v.lang.toLowerCase().startsWith('de'));
    };
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
  }

  speak(text: string, voice?: VoiceKind, rate = 0.95): void {
    this.speakAll([{ text, voice }], rate);
  }

  /** Reads the lines one after another, starting at `from`; `started` is called once it is heard. */
  speakAll(
    lines: readonly SpokenLine[],
    rate = 0.95,
    from = 0,
    started?: () => void,
  ): void {
    if (!this.supported || !lines.length) return;
    this.stop();
    const run = ++this.run;
    this.speaking.set(true);
    lines.slice(from).forEach((line, offset) => {
      const index = from + offset;
      const utterance = new SpeechSynthesisUtterance(line.text);
      utterance.lang = 'de-DE';
      utterance.rate = rate;
      const { voice, pitch } = this.pick(line.voice);
      if (voice) utterance.voice = voice;
      utterance.pitch = pitch;
      utterance.onstart = () => {
        if (run !== this.run) return;
        this.current.set(index);
        if (offset === 0) started?.();
      };
      if (index === lines.length - 1) {
        utterance.onend = () => this.finish(run);
      }
      utterance.onerror = () => this.finish(run);
      speechSynthesis.speak(utterance);
    });
  }

  stop(): void {
    if (!this.supported) return;
    this.run++;
    speechSynthesis.cancel();
    this.speaking.set(false);
    this.current.set(null);
  }

  private finish(run: number): void {
    if (run !== this.run) return;
    this.speaking.set(false);
    this.current.set(null);
  }

  private pick(kind?: VoiceKind): {
    voice?: SpeechSynthesisVoice;
    pitch: number;
  } {
    if (!kind) return { voice: this.voices[0], pitch: 1 };
    const named = this.voices.find((v) =>
      (kind === 'female' ? FEMALE : MALE).test(v.name),
    );
    if (named) return { voice: named, pitch: 1 };
    // No telling which voice is which: use two different voices if there are two.
    if (this.voices.length > 1) {
      return { voice: this.voices[kind === 'female' ? 0 : 1], pitch: 1 };
    }
    return { voice: this.voices[0], pitch: kind === 'female' ? 1.15 : 0.85 };
  }
}
