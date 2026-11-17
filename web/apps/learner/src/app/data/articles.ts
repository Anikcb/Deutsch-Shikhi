export type Article = 'der' | 'die' | 'das';

/** A gender rule explained in English and Bengali. */
export interface ArticleRule {
  en: string;
  bn: string;
}

const NO_RULE: ArticleRule = {
  en: 'No reliable rule for this noun: learn it together with its article.',
  bn: 'এখানে নির্ভরযোগ্য নিয়ম নেই: আর্টিকেলসহ শব্দটি মুখস্থ করুন।',
};

const DAYS = [
  'montag',
  'dienstag',
  'mittwoch',
  'donnerstag',
  'freitag',
  'samstag',
  'sonntag',
];

/**
 * The ending-based rule that explains a noun's gender, when one applies.
 * Rules only fire when they agree with the real article, so they never mislead.
 */
export function articleRule(word: string, article: Article): ArticleRule {
  const w = word.toLowerCase();
  if (article === 'die' && /(ung|heit|keit|schaft|ion|tät)$/.test(w)) {
    return {
      en: 'Nouns ending in -ung, -heit, -keit, -schaft, -ion or -tät are die.',
      bn: '-ung, -heit, -keit, -schaft, -ion বা -tät দিয়ে শেষ হলে die।',
    };
  }
  if (article === 'das' && /(chen|lein)$/.test(w)) {
    return {
      en: 'Nouns ending in -chen or -lein are always das.',
      bn: '-chen বা -lein দিয়ে শেষ হলে সবসময় das।',
    };
  }
  if (article === 'der' && DAYS.includes(w)) {
    return { en: 'Days of the week are der.', bn: 'সপ্তাহের দিনের নাম der।' };
  }
  if (article === 'der' && /(ismus|ling)$/.test(w)) {
    return {
      en: 'Nouns ending in -ismus or -ling are der.',
      bn: '-ismus বা -ling দিয়ে শেষ হলে der।',
    };
  }
  return NO_RULE;
}
