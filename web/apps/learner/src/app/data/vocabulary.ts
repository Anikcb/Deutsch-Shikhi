import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

/** One vocabulary entry, as defined by content-samples/vocabulary/vocabulary.schema.json. */
export interface VocabularyEntry {
  /** Permanent id from the Content service (absent in the bundled offline copy). */
  id?: string;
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

/** Word count per level, from GET /api/content/levels (levels without words are left out). */
export interface LevelSummary {
  code: string;
  entries: number;
}

/** Levels with published vocabulary and their word counts, from the Content service. */
export const levelsUrl = '/api/content/levels';

/** A level's vocabulary from the Content service, through the gateway. */
export function vocabularyUrl(level: string): string {
  return `/api/content/levels/${level.toUpperCase()}/vocabulary`;
}

/** The copy bundled with the app (public/data), used when the Content service is unreachable. */
export function offlineVocabularyUrl(level: string): string {
  return `/data/vocabulary/${level.toUpperCase()}.json`;
}

const LEVEL_VOCABULARY = /^\/api\/content\/levels\/([A-Za-z0-9]+)\/vocabulary$/;

/**
 * Falls back to the bundled vocabulary when the Content service cannot be reached
 * (network error or a 5xx from the gateway), e.g. when the learner app runs on its own.
 */
export const offlineVocabularyInterceptor: HttpInterceptorFn = (
  request,
  next,
) => {
  const level = LEVEL_VOCABULARY.exec(request.url)?.[1];
  if (!level) return next(request);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        (error.status === 0 || error.status >= 500)
      ) {
        console.warn(
          `Content service unavailable (${error.status}); using the bundled ${level} vocabulary.`,
        );
        return next(request.clone({ url: offlineVocabularyUrl(level) }));
      }
      return throwError(() => error);
    }),
  );
};

/** Word as a German speaker would say it in a list: with its article for nouns. */
export function spokenForm(entry: VocabularyEntry): string {
  return entry.article ? `${entry.article} ${entry.word}` : entry.word;
}
