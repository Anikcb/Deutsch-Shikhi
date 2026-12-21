import { checkDictation, isPerfect, pickSentences } from './dictation';
import { VocabularyEntry } from './vocabulary';

const entry = (word: string, ...sentences: string[]): VocabularyEntry => ({
  word,
  partOfSpeech: 'noun',
  level: 'A1',
  topic: 'Test',
  meanings: { bn: word },
  examples: sentences.map((de) => ({ de })),
});

const kinds = (expected: string, typed: string) =>
  checkDictation(expected, typed).map((w) => w.kind);

describe('pickSentences', () => {
  const pick = (words: VocabularyEntry[], level = 'A1', count = 5) =>
    pickSentences(words, level, count, () => 0).map((s) => s.text);

  it('leaves out sentences that are too short or too long for the level', () => {
    const nine = 'Ich gehe heute mit meiner Schwester in die Stadt.';
    const words = [entry('a', 'Guten Tag!', 'Honig ist süß.', nine)];

    expect(pick(words)).toEqual(['Honig ist süß.']);
    expect(pick(words, 'A2')).toHaveLength(2);
  });

  it('leaves out digits and symbols, which can be written in several ways', () => {
    expect(
      pick([
        entry(
          'a',
          'Der Zug fährt um 10 Uhr.',
          'Das kostet fünf € mehr.',
          'Wer eher (heute) fertig ist, geht.',
          'Kommst du auch mit?',
        ),
      ]),
    ).toEqual(['Kommst du auch mit?']);
  });

  it('leaves out sentences that start with a dictionary label', () => {
    expect(
      pick([entry('nach', 'veraltet: Sie reisen nach der Schweiz.')]),
    ).toEqual([]);
  });

  it('never picks the same sentence twice and stops at the count', () => {
    const same = 'Ich wohne in Berlin.';
    expect(pick([entry('a', same), entry('b', same)])).toEqual([same]);
    expect(
      pick([entry('a', same, 'Honig ist süß.', 'Das ist gut.')], 'A1', 2),
    ).toHaveLength(2);
  });
});

describe('checkDictation', () => {
  it('ignores punctuation and extra spaces', () => {
    const words = checkDictation('Ja, ich komme mit!', '  ja ich  komme mit ');
    expect(words.map((w) => w.kind)).toEqual(['case', 'right', 'right', 'right']);
    expect(isPerfect(checkDictation('Ja, ich komme.', 'Ja ich komme'))).toBe(true);
  });

  it('marks the letters that are wrong in a misspelled word', () => {
    const [, word] = checkDictation('Das Mädchen', 'Das Madchen');
    expect(word).toEqual({
      kind: 'wrong',
      expected: [
        { text: 'M', ok: true },
        { text: 'ä', ok: false },
        { text: 'dchen', ok: true },
      ],
      typed: [
        { text: 'M', ok: true },
        { text: 'a', ok: false },
        { text: 'dchen', ok: true },
      ],
    });
  });

  it('reports a small letter on a noun as a capital-letter mistake', () => {
    expect(kinds('Das Haus ist groß.', 'Das haus ist groß')).toEqual([
      'right',
      'case',
      'right',
      'right',
    ]);
  });

  it('accepts Sie for sie, because they sound the same', () => {
    expect(isPerfect(checkDictation('Kommen Sie mit?', 'Kommen sie mit'))).toBe(true);
    expect(isPerfect(checkDictation('Sie kommt mit.', 'sie kommt mit'))).toBe(false);
  });

  it('keeps the other words right when one is missing or added', () => {
    expect(kinds('Ich habe heute keine Zeit.', 'Ich habe keine Zeit')).toEqual([
      'right',
      'right',
      'missing',
      'right',
      'right',
    ]);
    expect(kinds('Ich habe Zeit.', 'Ich habe jetzt Zeit')).toEqual([
      'right',
      'right',
      'extra',
      'right',
    ]);
  });

  it('treats an empty answer as all words missing', () => {
    expect(kinds('Honig ist süß.', '')).toEqual(['missing', 'missing', 'missing']);
  });

  it('accepts ä typed as a letter plus two dots, as some keyboards send it', () => {
    expect(isPerfect(checkDictation('Käse ist gut.', 'Ka\u0308se ist gut'))).toBe(true);
  });
});
