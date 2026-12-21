export type LevelCode = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface Level {
  code: LevelCode;
  /** German level name, as shown on the departure board. */
  de: string;
  name: string;
  nameBn: string;
  stage: 'Basic user' | 'Independent user' | 'Proficient user';
  summary: string;
  topics: string[];
  /** True when the level's vocabulary list is published. */
  hasVocabulary?: boolean;
  /** True when the level has grammar, reading and listening lessons. */
  hasLessons?: boolean;
  /** True when the level has reading lessons (a level may have them before grammar and listening). */
  hasReading?: boolean;
  /** True when the level has Schreiben tasks with AI feedback. */
  hasWriting?: boolean;
  /** True when the level has Sprechen tasks. */
  hasSpeaking?: boolean;
  /** True when the level has a mock exam. */
  hasTests?: boolean;
}

/** CEFR levels in learning order. */
export const LEVELS: readonly Level[] = [
  {
    code: 'A1',
    de: 'Anfänger',
    name: 'Beginner',
    nameBn: 'শুরুর স্তর',
    stage: 'Basic user',
    summary: 'Introduce yourself, count, and handle everyday phrases.',
    topics: ['Greetings', 'Family', 'Numbers', 'At home'],
    hasVocabulary: true,
    hasLessons: true,
    hasWriting: true,
    hasSpeaking: true,
    hasTests: true,
  },
  {
    code: 'A2',
    de: 'Grundstufe',
    name: 'Elementary',
    nameBn: 'প্রাথমিক',
    stage: 'Basic user',
    summary: 'Shop, travel, talk about work and hold simple conversations.',
    topics: ['Shopping', 'Travel', 'Work', 'Health'],
    hasVocabulary: true,
    hasLessons: true,
    hasWriting: true,
  },
  {
    code: 'B1',
    de: 'Mittelstufe',
    name: 'Intermediate',
    nameBn: 'মধ্যম',
    stage: 'Independent user',
    summary:
      'Describe experiences, plans and opinions. Often needed for visas and Ausbildung.',
    topics: ['Opinions', 'Media', 'Jobs', 'Living in Germany'],
    hasVocabulary: true,
    hasReading: true,
  },
  {
    code: 'B2',
    de: 'Obere Mittelstufe',
    name: 'Upper intermediate',
    nameBn: 'উচ্চ-মধ্যম',
    stage: 'Independent user',
    summary: 'Understand complex texts and discuss professional topics.',
    topics: ['Society', 'Science', 'Career', 'Debate'],
  },
  {
    code: 'C1',
    de: 'Fortgeschritten',
    name: 'Advanced',
    nameBn: 'উন্নত',
    stage: 'Proficient user',
    summary: 'Use German fluently and flexibly for study and work.',
    topics: ['Academic writing', 'Presentations', 'Nuance', 'Idioms'],
  },
  {
    code: 'C2',
    de: 'Profi',
    name: 'Proficient',
    nameBn: 'দক্ষ',
    stage: 'Proficient user',
    summary: 'Understand virtually everything and express yourself precisely.',
    topics: ['Literature', 'Style', 'Precision', 'Specialist texts'],
  },
];

export function findLevel(code: string | undefined): Level | undefined {
  return LEVELS.find((l) => l.code === code?.toUpperCase());
}
