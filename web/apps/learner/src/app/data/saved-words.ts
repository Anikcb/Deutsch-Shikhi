import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ReadingWord } from './lessons';
import { LEVELS } from './levels';
import { ProgressSync } from './progress-sync';
import { ReviewStore, cardKey, parseCardKey } from './review-store';
import { VocabularyEntry, vocabularyUrl } from './vocabulary';

/** "no-card": no level's word list has the word, so there is no flashcard to save. */
export type SaveResult = 'saved' | 'no-card' | 'failed';

/**
 * Saves words from reading texts to the flashcards. A saved word is the vocabulary card itself,
 * due now and with no reviews yet, so it comes up in the next session of its level.
 */
@Injectable({ providedIn: 'root' })
export class SavedWords {
  private readonly http = inject(HttpClient);
  private readonly store = inject(ReviewStore);
  private readonly sync = inject(ProgressSync);
  /** Word lists already downloaded during this visit. */
  private readonly lists = new Map<string, VocabularyEntry[]>();

  /** The level of each word that has a card, whether it was saved or reviewed. */
  private readonly levels = computed(() => {
    const levels = new Map<string, string>();
    for (const key of Object.keys(this.store.states())) {
      const card = parseCardKey(key);
      if (card) levels.set(card.word, card.level);
    }
    return levels;
  });

  /** The level whose flashcards have this word already. */
  levelOf(word: ReadingWord): string | undefined {
    return this.levels().get(word.word);
  }

  async save(word: ReadingWord): Promise<SaveResult> {
    if (this.levelOf(word)) return 'saved';
    try {
      const entry = await this.find(word);
      if (!entry) return 'no-card';
      const key = cardKey(entry);
      if (!this.store.states()[key]) {
        const state = { due: Date.now(), interval: 0, reps: 0 };
        this.store.set(key, state);
        this.sync.save(entry, state);
      }
      return 'saved';
    } catch {
      return 'failed';
    }
  }

  /** A text can use a word that another level's list teaches: its own level first, then the rest. */
  private async find(word: ReadingWord): Promise<VocabularyEntry | undefined> {
    const codes = LEVELS.filter((l) => l.hasVocabulary).map((l) => l.code);
    const inOrder = [
      ...codes.filter((code) => code === word.level),
      ...codes.filter((code) => code !== word.level),
    ];
    for (const code of inOrder) {
      const matches = (await this.list(code)).filter(
        (entry) => entry.word === word.word,
      );
      const match =
        matches.find((entry) => entry.article === word.article) ?? matches[0];
      if (match) return match;
    }
    return undefined;
  }

  private async list(code: string): Promise<VocabularyEntry[]> {
    let list = this.lists.get(code);
    if (!list) {
      list = await firstValueFrom(
        this.http.get<VocabularyEntry[]>(vocabularyUrl(code)),
      );
      this.lists.set(code, list);
    }
    return list;
  }
}
