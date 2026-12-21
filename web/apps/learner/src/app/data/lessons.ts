import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

/** Lessons from the Content service; the shapes follow content-samples/<kind>/<kind>.schema.json. */

/** "tests" are the mock exams (see mock-exam.ts). */
export type LessonKind =
  'grammar' | 'listening' | 'reading' | 'speaking' | 'tests';

/** The same text in English and Bengali. German inside may be marked **bold**. */
export interface LessonText {
  en: string;
  bn: string;
}

/** A lesson in a level's list. */
export interface LessonSummary {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  exercises: number;
}

export interface ChoiceExercise {
  type: 'choice';
  instruction?: LessonText;
  prompt: string;
  options: string[];
  answer: number;
  explain: LessonText;
}

export interface FillExercise {
  type: 'fill';
  instruction?: LessonText;
  /** Contains ___ where the answer goes. */
  prompt: string;
  answers: string[];
  explain: LessonText;
}

export type Exercise = ChoiceExercise | FillExercise;

/** An answer the learner has just checked. */
export interface ExerciseAnswer {
  exercise: Exercise;
  right: boolean;
  /** The option or the text the learner chose. */
  yours: string;
}

export type GrammarBlock =
  | { type: 'text' | 'tip'; en: string; bn: string }
  | { type: 'table'; caption?: LessonText; head: string[]; rows: string[][] }
  | { type: 'examples'; items: { de: string; en: string; bn: string }[] };

export interface GrammarLesson {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  blocks: GrammarBlock[];
  exercises: Exercise[];
  needsReview?: string[];
}

export interface Speaker {
  id: string;
  name: string;
  voice: 'female' | 'male';
}

export interface DialogueLine {
  speaker: string;
  de: string;
  en: string;
  bn: string;
}

export interface ListeningLesson {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  situation: LessonText;
  speakers: Speaker[];
  lines: DialogueLine[];
  questions: ChoiceExercise[];
  needsReview?: string[];
}

export type TextType =
  'email' | 'message' | 'notice' | 'ad' | 'story' | 'postcard' | 'schedule';

/** A word the learner can tap; forms are the spellings in the text. */
export interface ReadingWord {
  forms: string[];
  word: string;
  article?: 'der' | 'die' | 'das';
  level: string;
  en: string;
  bn: string;
}

export interface ReadingLesson {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  textType: TextType;
  /** One paragraph (or line of a notice) each; "\n" inside breaks the line. */
  paragraphs: { de: string; en: string; bn: string }[];
  words: ReadingWord[];
  questions: ChoiceExercise[];
  needsReview?: string[];
}

export interface SpokenSentence {
  de: string;
  en: string;
  bn: string;
}

/** One speaking task: answer the partner or use the words on the card. */
export interface SpeakingCard {
  task: LessonText;
  cues?: string[];
  partner?: SpokenSentence & { voice: 'female' | 'male' };
  model: SpokenSentence[];
  checks: LessonText[];
}

export interface SpeakingSet {
  slug: string;
  level: string;
  title: LessonText;
  summary: LessonText;
  /** Teil 1, 2 or 3 of the speaking exam. */
  part: number;
  instruction: LessonText;
  phrases: SpokenSentence[];
  cards: SpeakingCard[];
  needsReview?: string[];
}

/** A piece of a paragraph: a word (with its entry when it can be tapped) or what lies between words. */
export interface TextPiece {
  text: string;
  word?: ReadingWord;
}

/** Same rule as the Content importer: letters, with inner hyphens (S-Bahn). */
const TEXT_WORD = /\p{L}+(?:-\p{L}+)*/gu;

/** Looks words up by any of their forms, ignoring case. */
export function wordIndex(words: ReadingWord[]): Map<string, ReadingWord> {
  const index = new Map<string, ReadingWord>();
  for (const word of words)
    for (const form of word.forms)
      index.set(form.toLocaleLowerCase('de'), word);
  return index;
}

/** Splits German text into words and the spaces and punctuation between them. */
export function textPieces(
  text: string,
  index: Map<string, ReadingWord>,
): TextPiece[] {
  const pieces: TextPiece[] = [];
  let last = 0;
  for (const match of text.matchAll(TEXT_WORD)) {
    const start = match.index ?? 0;
    if (start > last) pieces.push({ text: text.slice(last, start) });
    pieces.push({
      text: match[0],
      word: index.get(match[0].toLocaleLowerCase('de')),
    });
    last = start + match[0].length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last) });
  return pieces;
}

/** How many of a text's key words belong to each level, in level order. */
export function wordLevels(
  words: ReadingWord[],
): { level: string; count: number; share: number }[] {
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w.level, (counts.get(w.level) ?? 0) + 1);
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([level, count]) => ({
      level,
      count,
      share: Math.round((count / words.length) * 100),
    }));
}

export function lessonsUrl(kind: LessonKind, level: string): string {
  return `/api/content/levels/${level.toUpperCase()}/${kind}`;
}

export function lessonUrl(
  kind: LessonKind,
  level: string,
  slug: string,
): string {
  return `${lessonsUrl(kind, level)}/${encodeURIComponent(slug)}`;
}

/** Ignores case, extra spaces and a final full stop, so "Könnt " counts for "könnt". */
function normalise(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]$/, '')
    .toLocaleLowerCase('de');
}

/**
 * The copy bundled with the app (public build of content-samples, see
 * scripts/bundle-lessons.mjs): a level's list is index.json, a lesson is <slug>.json.
 */
export function offlineLessonsUrl(
  kind: LessonKind,
  level: string,
  slug?: string,
): string {
  return `/data/lessons/${kind}/${level.toUpperCase()}/${slug ?? 'index'}.json`;
}

const LESSONS =
  /^\/api\/content\/levels\/([A-Za-z0-9]+)\/(grammar|listening|reading|speaking|tests)(?:\/([^/]+))?$/;

/**
 * Falls back to the bundled lessons when the Content service cannot be reached
 * (network error or a 5xx from the gateway), e.g. when the learner app runs on its own.
 */
export const offlineLessonsInterceptor: HttpInterceptorFn = (request, next) => {
  const match = LESSONS.exec(request.url);
  if (!match) return next(request);
  const [, level, kind, slug] = match;
  return next(request).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        (error.status === 0 || error.status >= 500)
      ) {
        console.warn(
          `Content service unavailable (${error.status}); using the bundled ${level} ${kind}.`,
        );
        const url = offlineLessonsUrl(
          kind as LessonKind,
          level,
          slug && encodeURIComponent(decodeURIComponent(slug)),
        );
        return next(request.clone({ url }));
      }
      return throwError(() => error);
    }),
  );
};

/** True when the answer is right: the option's index for choice, the typed text for fill. */
export function isCorrect(
  exercise: Exercise,
  answer: number | string,
): boolean {
  if (exercise.type === 'choice') return answer === exercise.answer;
  const given = normalise(String(answer));
  return given !== '' && exercise.answers.some((a) => normalise(a) === given);
}

/** The right answer as text, for feedback. */
export function rightAnswer(exercise: Exercise): string {
  return exercise.type === 'choice'
    ? exercise.options[exercise.answer]
    : exercise.answers[0];
}

/** Splits text on **bold** markers: odd parts are bold. */
export function emphasisParts(text: string): { text: string; bold: boolean }[] {
  return text
    .split('**')
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((p) => p.text !== '');
}
