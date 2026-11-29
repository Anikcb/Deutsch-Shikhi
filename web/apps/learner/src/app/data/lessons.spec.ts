import {
  Exercise,
  ReadingWord,
  emphasisParts,
  isCorrect,
  rightAnswer,
  textPieces,
  wordIndex,
  wordLevels,
} from './lessons';

const fill: Exercise = {
  type: 'fill',
  prompt: '___ ihr mir helfen?',
  answers: ['Könnt'],
  explain: { en: 'ihr → könnt', bn: 'ihr → könnt' },
};

const choice: Exercise = {
  type: 'choice',
  prompt: 'Ich ___ Deutsch.',
  options: ['lerne', 'lernst'],
  answer: 0,
  explain: { en: 'ich → -e', bn: 'ich → -e' },
};

describe('isCorrect', () => {
  it('accepts a typed answer regardless of case, spaces and a final full stop', () => {
    expect(isCorrect(fill, 'könnt')).toBe(true);
    expect(isCorrect(fill, '  Könnt. ')).toBe(true);
    expect(isCorrect(fill, 'kann')).toBe(false);
    expect(isCorrect(fill, '   ')).toBe(false);
  });

  it('compares a chosen option by its position', () => {
    expect(isCorrect(choice, 0)).toBe(true);
    expect(isCorrect(choice, 1)).toBe(false);
    expect(rightAnswer(choice)).toBe('lerne');
    expect(rightAnswer(fill)).toBe('Könnt');
  });
});

describe('emphasisParts', () => {
  it('turns **bold** markers into bold parts', () => {
    expect(emphasisParts('Ich **bin** Rahim.')).toEqual([
      { text: 'Ich ', bold: false },
      { text: 'bin', bold: true },
      { text: ' Rahim.', bold: false },
    ]);
    expect(emphasisParts('**Sind** Sie')).toEqual([
      { text: 'Sind', bold: true },
      { text: ' Sie', bold: false },
    ]);
  });
});

const WORDS: ReadingWord[] = [
  { forms: ['stehe', 'auf'], word: 'aufstehen', level: 'A1', en: 'to get up', bn: 'ঘুম থেকে ওঠা' },
  { forms: ['S-Bahn'], word: 'S-Bahn', article: 'die', level: 'A1', en: 'city train', bn: 'শহরের ট্রেন' },
  { forms: ['anstrengend'], word: 'anstrengend', level: 'A2', en: 'tiring', bn: 'ক্লান্তিকর' },
];

describe('textPieces', () => {
  it('finds tappable words by any form, ignoring case, and keeps everything in between', () => {
    const pieces = textPieces('Stehe früh auf, dann S-Bahn!', wordIndex(WORDS));

    expect(pieces.map((p) => p.text).join('')).toBe('Stehe früh auf, dann S-Bahn!');
    expect(pieces.filter((p) => p.word).map((p) => [p.text, p.word?.word])).toEqual([
      ['Stehe', 'aufstehen'],
      ['auf', 'aufstehen'],
      ['S-Bahn', 'S-Bahn'],
    ]);
    expect(pieces.find((p) => p.text === 'früh')?.word).toBeUndefined();
  });
});

describe('wordLevels', () => {
  it('counts key words per level, in level order', () => {
    expect(wordLevels([WORDS[2], ...WORDS])).toEqual([
      { level: 'A1', count: 2, share: 50 },
      { level: 'A2', count: 2, share: 50 },
    ]);
  });
});
