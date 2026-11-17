/** One vocabulary entry, as defined by content-samples/vocabulary/vocabulary.schema.json. */
export interface VocabularyEntry {
  word: string;
  article?: 'der' | 'die' | 'das';
  plural?: string | null;
  pluralOnly?: boolean;
  partOfSpeech: PartOfSpeech;
  level: string;
  topic: string;
  meanings: { bn: string; en?: string };
  examples?: { de: string; bn?: string; en?: string }[];
  verb?: {
    separablePrefix?: string;
    auxiliary: 'haben' | 'sein';
    praesens: Record<'ich' | 'du' | 'er' | 'wir' | 'ihr' | 'sie', string>;
    praeteritum: string;
    partizip2: string;
  };
  source?: { name: string; url: string; license: string };
  needsReview?: string[];
}

export type PartOfSpeech =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'preposition'
  | 'pronoun'
  | 'conjunction'
  | 'phrase'
  | 'other';

/** Where the learner app reads a level's vocabulary (served from public/data). */
export function vocabularyUrl(level: string): string {
  return `/data/vocabulary/${level.toUpperCase()}.json`;
}

/** Word as a German speaker would say it in a list: with its article for nouns. */
export function spokenForm(entry: VocabularyEntry): string {
  return entry.article ? `${entry.article} ${entry.word}` : entry.word;
}
