import { shuffle } from './shuffle';
import { VocabularyEntry, spokenForm } from './vocabulary';

/** A sentence to write down, with the word whose example it is. */
export interface DictationSentence {
  text: string;
  entry: VocabularyEntry;
}

/** A sentence to write down with all that is shown afterwards; the mistake notebook keeps it. */
export interface DictationTask {
  type: 'dictation';
  text: string;
  /** The word the sentence is an example of, with its article. */
  word: string;
  meanings: VocabularyEntry['meanings'];
  source?: VocabularyEntry['source'];
}

export const dictationTask = ({
  text,
  entry,
}: DictationSentence): DictationTask => ({
  type: 'dictation',
  text,
  word: spokenForm(entry),
  meanings: entry.meanings,
  source: entry.source,
});

/** Neighbouring letters that are all right or all wrong. */
export interface LetterRun {
  text: string;
  ok: boolean;
}

/** One word of the answer next to the word that was read; "case" is right except for a capital. */
export interface WordResult {
  kind: 'right' | 'case' | 'wrong' | 'missing' | 'extra';
  /** The word that was read; empty for an extra word. */
  expected: LetterRun[];
  /** What the learner wrote; empty for a missing word. */
  typed: LetterRun[];
}

const MIN_WORDS = 3;
/** Longest sentence per level; longer ones are hard to keep in mind while writing. */
const MAX_WORDS: Record<string, number> = { A1: 8, A2: 10 };
const MAX_WORDS_ABOVE = 12;

/**
 * Letters and plain punctuation: "10 Uhr" or "5 €" could be written in several right ways. No
 * colon either, because it follows the dictionary's labels ("veraltet: Sie reisen …").
 */
const PLAIN = /^[\p{L}\s.,!?'’;–-]+$/u;

/** "Sie kommen" and "sie kommen" sound the same, so inside a sentence either is accepted. */
const POLITE = new Set(
  'sie ihnen ihr ihre ihrem ihren ihrer ihres'.split(' '),
);

/** The words of a sentence without the punctuation around them. */
export function dictationWords(sentence: string): string[] {
  return sentence
    .normalize('NFC')
    .replace(/’/g, "'")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
}

/** Random example sentences that suit the level, each one once. */
export function pickSentences(
  words: readonly VocabularyEntry[],
  level: string,
  count = 5,
  random = Math.random,
): DictationSentence[] {
  const max = MAX_WORDS[level] ?? MAX_WORDS_ABOVE;
  const sentences = new Map<string, DictationSentence>();
  for (const entry of words) {
    for (const { de } of entry.examples ?? []) {
      const length = dictationWords(de).length;
      if (length >= MIN_WORDS && length <= max && PLAIN.test(de))
        sentences.set(de, { text: de, entry });
    }
  }
  return shuffle([...sentences.values()], random).slice(0, count);
}

/** Compares an answer with the sentence word by word; punctuation does not count. */
export function checkDictation(sentence: string, answer: string): WordResult[] {
  const expected = dictationWords(sentence);
  const typed = dictationWords(answer);
  const starts = sentenceStarts(sentence);

  const isRight = (i: number, j: number) => {
    const word = expected[i];
    if (word === typed[j]) return true;
    const lower = word.toLowerCase();
    return !starts.has(i) && POLITE.has(lower) && typed[j].toLowerCase() === lower;
  };
  // A pair costs less than one missing plus one extra word, and similar words cost least.
  const pairs = align(expected.length, typed.length, 3, (i, j) => {
    if (isRight(i, j)) return 0;
    const a = expected[i].toLowerCase();
    const b = typed[j].toLowerCase();
    return a === b ? 1 : 2 + 3 * (1 - similarity(a, b));
  });

  return pairs.map(([i, j]): WordResult => {
    if (j === null) {
      return { kind: 'missing', expected: whole(expected[i ?? 0]), typed: [] };
    }
    if (i === null) {
      return { kind: 'extra', expected: [], typed: whole(typed[j]) };
    }
    if (isRight(i, j)) {
      return {
        kind: 'right',
        expected: whole(expected[i]),
        typed: whole(typed[j]),
      };
    }
    const sameLetters = expected[i].toLowerCase() === typed[j].toLowerCase();
    return {
      kind: sameLetters ? 'case' : 'wrong',
      ...compareLetters(expected[i], typed[j]),
    };
  });
}

export const isPerfect = (words: readonly WordResult[]): boolean =>
  words.every((w) => w.kind === 'right');

const whole = (text: string): LetterRun[] => [{ text, ok: true }];

/** Positions of the words that begin a sentence, where a capital is always needed. */
function sentenceStarts(text: string): Set<number> {
  const starts = new Set<number>();
  let position = 0;
  for (const part of text.split(/(?<=[.!?])\s+/)) {
    starts.add(position);
    position += dictationWords(part).length;
  }
  return starts;
}

type Pair = [number | null, number | null];

/** The cheapest way to line up two sequences: matched pairs, or an item left alone for `gap`. */
function align(
  n: number,
  m: number,
  gap: number,
  pairCost: (i: number, j: number) => number,
): Pair[] {
  const cost = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0) * gap),
  );
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      cost[i][j] = Math.min(
        cost[i - 1][j - 1] + pairCost(i - 1, j - 1),
        cost[i - 1][j] + gap,
        cost[i][j - 1] + gap,
      );
    }
  }
  const pairs: Pair[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      cost[i][j] === cost[i - 1][j - 1] + pairCost(i - 1, j - 1)
    ) {
      pairs.push([--i, --j]);
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + gap) {
      pairs.push([--i, null]);
    } else {
      pairs.push([null, --j]);
    }
  }
  return pairs.reverse();
}

/** Lines up equal letters; every other letter is left alone. */
const alignLetters = (a: string[], b: string[]): Pair[] =>
  align(a.length, b.length, 1, (i, j) => (a[i] === b[j] ? 0 : Infinity));

/** Share of letters two words have in common, from 0 to 1. */
function similarity(a: string, b: string): number {
  const [x, y] = [[...a], [...b]];
  const same = alignLetters(x, y).filter(([i, j]) => i !== null && j !== null);
  return (2 * same.length) / (x.length + y.length);
}

function compareLetters(
  expected: string,
  typed: string,
): Pick<WordResult, 'expected' | 'typed'> {
  const [a, b] = [[...expected], [...typed]];
  const result = { expected: [] as LetterRun[], typed: [] as LetterRun[] };
  const add = (runs: LetterRun[], text: string, ok: boolean) => {
    const last = runs[runs.length - 1];
    if (last?.ok === ok) last.text += text;
    else runs.push({ text, ok });
  };
  for (const [i, j] of alignLetters(a, b)) {
    const ok = i !== null && j !== null;
    if (i !== null) add(result.expected, a[i], ok);
    if (j !== null) add(result.typed, b[j], ok);
  }
  return result;
}
