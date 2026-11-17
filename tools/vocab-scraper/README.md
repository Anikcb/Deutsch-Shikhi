# Vocabulary scraper

Builds vocabulary files from [German Wiktionary](https://de.wiktionary.org) (CC BY-SA 4.0).

| File | Purpose |
| --- | --- |
| `a1_words.txt` | The A1 list: one line per word or phrase with part of speech, topic, English, Bengali and (nouns) article and plural. Format and topic codes are explained at the top of the file |
| `a2_words.txt` | The A2 list, same format. It contains the original A2 selection plus general A2 words found missing when we compared our lists with a published A2 course (selection and meanings are our own). Words already in A1 are not repeated |
| `curated_<level>.json` | Corrections and extras: articles and plurals where Wiktionary shows another sense, verb forms Wiktionary lacks, example sentences |
| `scrape_wiktionary.py` | Fetches the pages (50 per request, cached in `.cache/`) and writes the output |
| `test_scrape_wiktionary.py` | Parser tests, no network |

```bash
python3 scrape_wiktionary.py --level A1
python3 scrape_wiktionary.py --level A2
```

Output:

- `content-samples/vocabulary/<LEVEL>/<NN>-<topic>.json` — one file per topic, valid against `vocabulary.schema.json`,
  numbered in the order the topics are declared in the word list (the learning order)
- `web/apps/learner/public/data/vocabulary/<LEVEL>.json` — all entries in one file for the learner app

`<level>_words.txt` is the source for each level (an older `<level>_headwords.json` format is still read if a level has no `.txt` list). Phrases are never
looked up; words without a usable Wiktionary page are built from the list alone (no `source`).
The scraper prints where Wiktionary's article or plural differs from the list, so the list or
`curated_<level>.json` can be corrected. It waits and retries when Wiktionary rate-limits it.

Headword conventions:

- Reflexive verbs are written with `sich` (`"sich freuen"`); the scraper looks up `freuen` and adds
  the pronouns (`freue mich`, `freust dich`, …).
- Part of speech keys: `noun`, `verb`, `adjective`, `adverb`, `preposition`, `pronoun`,
  `conjunction`, `phrase`, `other` (in `a1_words.txt`: `n`, `v`, `adj`, `adv`, `prep`, `pron`,
  `conj`, `ph`, `o`).
- Verbs are listed by their infinitive: "etwas korrigieren" is `korrigieren`, "um|ziehen" is
  `umziehen`.

Every entry links to its Wiktionary page in `source`. Fields we wrote or corrected ourselves
(Bengali meanings, articles, plurals, verb forms, example sentences) are listed in
`needsReview` and should be checked by an editor.

The official Goethe-Institut word lists are copyrighted and are **not** copied; the
headword lists are our own selection of common words for each level.
