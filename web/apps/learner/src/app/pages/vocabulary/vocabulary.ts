import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { findLevel } from '../../data/levels';
import {
  PartOfSpeech,
  VocabularyEntry,
  spokenForm,
  vocabularyUrl,
} from '../../data/vocabulary';
import { Icon } from '../../shared/icon';

type TypeFilter = 'all' | 'noun' | 'verb' | 'adjective' | 'other';

const TYPE_FILTERS: readonly { id: TypeFilter; label: string }[] = [
  { id: 'all', label: 'All words' },
  { id: 'noun', label: 'Nouns' },
  { id: 'verb', label: 'Verbs' },
  { id: 'adjective', label: 'Adjectives' },
  { id: 'other', label: 'Other' },
];

const POS_LABEL: Record<PartOfSpeech, string> = {
  noun: 'Noun',
  verb: 'Verb',
  adjective: 'Adjective',
  adverb: 'Adverb',
  preposition: 'Preposition',
  pronoun: 'Pronoun',
  conjunction: 'Conjunction',
  phrase: 'Phrase',
  other: 'Word',
};

const PERSONS = ['ich', 'du', 'er', 'wir', 'ihr', 'sie'] as const;
const PERSON_LABEL: Record<(typeof PERSONS)[number], string> = {
  ich: 'ich',
  du: 'du',
  er: 'er / sie / es',
  wir: 'wir',
  ihr: 'ihr',
  sie: 'sie / Sie',
};

@Component({
  selector: 'ds-vocabulary',
  imports: [RouterLink, RouterLinkActive, Icon],
  templateUrl: './vocabulary.html',
  styleUrl: './vocabulary.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabularyPage {
  /** Bound from the :code route parameter. */
  readonly code = input<string>();

  protected readonly level = computed(() => findLevel(this.code()));
  protected readonly words = httpResource<VocabularyEntry[]>(() => {
    const level = this.level();
    return level ? vocabularyUrl(level.code) : undefined;
  });

  /** Levels with a published word list, for the level switch. */
  protected readonly levelCodes = ['A1', 'A2'] as const;

  /** Word counts per level from the Content service; the switch shows none while offline. */
  private readonly levelSummaries = httpResource<{ code: string; entries: number }[]>(
    () => '/api/content/levels',
  );

  protected levelCount(code: string): number | undefined {
    if (this.levelSummaries.error()) return undefined;
    return this.levelSummaries.value()?.find((l) => l.code === code)?.entries;
  }

  /** Optional search from the ?q= query parameter (the top bar search). */
  readonly q = input<string>();

  protected readonly query = linkedSignal(() => this.q() ?? '');
  protected readonly topic = signal<string | null>(null);
  protected readonly type = signal<TypeFilter>('all');

  protected readonly typeFilters = TYPE_FILTERS;
  protected readonly persons = PERSONS;
  protected readonly personLabel = PERSON_LABEL;
  protected readonly posLabel = POS_LABEL;
  protected readonly canSpeak =
    isPlatformBrowser(inject(PLATFORM_ID)) && 'speechSynthesis' in window;

  protected readonly all = computed(() =>
    this.words.hasValue() ? this.words.value() : [],
  );

  protected readonly topics = computed(() => {
    const counts = new Map<string, number>();
    for (const entry of this.all()) {
      counts.set(entry.topic, (counts.get(entry.topic) ?? 0) + 1);
    }
    return [...counts].map(([name, count]) => ({ name, count }));
  });

  protected readonly filtered = computed(() => {
    const query = normalise(this.query());
    const topic = this.topic();
    const type = this.type();
    return this.all().filter(
      (entry) =>
        (!topic || entry.topic === topic) &&
        matchesType(entry, type) &&
        (!query || searchText(entry).includes(query)),
    );
  });

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected selectTopic(topic: string | null): void {
    this.topic.set(topic);
  }

  protected selectType(type: TypeFilter): void {
    this.type.set(type);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.topic.set(null);
    this.type.set('all');
  }

  /** Reads the word aloud with the browser's German voice. */
  protected speak(entry: VocabularyEntry): void {
    if (!this.canSpeak) return;
    const utterance = new SpeechSynthesisUtterance(spokenForm(entry));
    utterance.lang = 'de-DE';
    utterance.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  protected perfect(entry: VocabularyEntry): string {
    const verb = entry.verb;
    if (!verb) return '';
    return `${verb.auxiliary === 'sein' ? 'ist' : 'hat'} ${verb.partizip2}`;
  }
}

function normalise(text: string): string {
  return text.trim().toLocaleLowerCase('de');
}

function searchText(entry: VocabularyEntry): string {
  return normalise(
    [
      entry.word,
      entry.plural ?? '',
      entry.meanings.bn,
      entry.meanings.en ?? '',
    ].join(' '),
  );
}

function matchesType(entry: VocabularyEntry, type: TypeFilter): boolean {
  if (type === 'all') return true;
  if (type === 'other')
    return !['noun', 'verb', 'adjective'].includes(entry.partOfSpeech);
  return entry.partOfSpeech === type;
}
