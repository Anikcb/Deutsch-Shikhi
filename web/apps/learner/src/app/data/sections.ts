import { IconName } from '../shared/icon';

export type SectionId =
  | 'vocabulary'
  | 'grammar'
  | 'reading'
  | 'listening'
  | 'writing'
  | 'tutorials'
  | 'tests';

export interface Section {
  id: SectionId;
  title: string;
  titleBn: string;
  icon: IconName;
  summary: string;
  features: string[];
  /** Shown on the section's page until it is built. */
  comingSoon?: string;
}

/**
 * The sections every level has. Each level is its own space: /levels/A1/grammar holds A1
 * grammar only, and nothing inside a section switches to another level.
 */
export const SECTIONS: readonly Section[] = [
  {
    id: 'vocabulary',
    title: 'Vocabulary',
    titleBn: 'শব্দভান্ডার',
    icon: 'cards',
    summary:
      'Words by topic with article, plural, Bengali meaning and audio, then flashcards.',
    features: [
      'Flashcards with spaced repetition',
      'der / die / das trainer',
      'Example sentences',
    ],
  },
  {
    id: 'grammar',
    title: 'Grammar',
    titleBn: 'ব্যাকরণ',
    icon: 'book',
    summary: 'Clear explanations in Bengali and English, followed by practice.',
    features: [
      'Tables and examples',
      'Common mistakes',
      'Exercises after every topic',
    ],
  },
  {
    id: 'reading',
    title: 'Reading',
    titleBn: 'পড়া',
    icon: 'search',
    summary:
      'Lesen practice with emails, messages, notices and short stories, then questions.',
    features: [
      'Tap any key word for its meaning',
      'Translation in Bengali and English',
      'Questions after each text',
    ],
  },
  {
    id: 'listening',
    title: 'Listening',
    titleBn: 'শোনা',
    icon: 'volume',
    summary:
      'Hören practice with everyday dialogues, announcements and questions.',
    features: [
      'Short dialogues at this level',
      'Transcript in German, help in Bengali',
      'Questions after each recording',
    ],
  },
  {
    id: 'writing',
    title: 'Writing',
    titleBn: 'লেখা',
    icon: 'tag',
    summary:
      'Schreiben practice: write a message or email for a real situation and get feedback in Bengali and English.',
    features: [
      'Tasks in the exam format',
      'Corrections with the grammar rule',
      'AI feedback in under a minute',
    ],
  },
  {
    id: 'tutorials',
    title: 'Tutorials',
    titleBn: 'টিউটোরিয়াল',
    icon: 'play',
    summary: 'Video lessons with notes, transcript and a short quiz.',
    features: [
      'Video lessons',
      'Notes and transcript',
      'Quiz after each video',
    ],
    comingSoon:
      'Video lessons for this level with notes, transcripts and a short quiz.',
  },
  {
    id: 'tests',
    title: 'Mock exams',
    titleBn: 'মক পরীক্ষা',
    icon: 'clock',
    summary: 'Topic tests and full mock exams in Goethe, telc and ÖSD format.',
    features: [
      'Lesen, Hören, Schreiben, Sprechen',
      'Timed mock exams',
      'Teacher feedback',
    ],
    comingSoon:
      'Timed mock exams for this level in Goethe, telc and ÖSD format.',
  },
];

export function findSection(id: string | undefined): Section | undefined {
  return SECTIONS.find((s) => s.id === id);
}
