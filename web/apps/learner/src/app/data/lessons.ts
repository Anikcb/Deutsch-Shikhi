/** Lessons from the Content service; the shapes follow content-samples/<kind>/<kind>.schema.json. */

export type LessonKind = 'grammar' | 'listening';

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
