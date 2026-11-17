import { IconName } from '../shared/icon';

export type SectionId = 'vocabulary' | 'grammar' | 'tutorials' | 'tests';

export interface Section {
  id: SectionId;
  title: string;
  titleBn: string;
  icon: IconName;
  summary: string;
  features: string[];
}

/** The four sections every level has. */
export const SECTIONS: readonly Section[] = [
  {
    id: 'vocabulary',
    title: 'Vocabulary',
    titleBn: 'শব্দভান্ডার',
    icon: 'cards',
    summary: 'Words by topic with article, plural, Bengali meaning and audio.',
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
  },
  {
    id: 'tests',
    title: 'Tests',
    titleBn: 'পরীক্ষা',
    icon: 'check',
    summary: 'Topic tests and full mock exams in Goethe, telc and ÖSD format.',
    features: [
      'Lesen, Hören, Schreiben, Sprechen',
      'Timed mock exams',
      'Teacher feedback',
    ],
  },
];

export function findSection(id: string | undefined): Section | undefined {
  return SECTIONS.find((s) => s.id === id);
}
