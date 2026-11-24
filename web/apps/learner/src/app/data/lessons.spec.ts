import { Exercise, emphasisParts, isCorrect, rightAnswer } from './lessons';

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
