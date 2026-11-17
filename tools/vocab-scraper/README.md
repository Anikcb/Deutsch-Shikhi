# Vocabulary scraper

Builds vocabulary files from [German Wiktionary](https://de.wiktionary.org) (CC BY-SA 4.0).

| File | Purpose |
| --- | --- |
| `<level>_headwords.json` | Our own list of headwords for a level, grouped by topic and part of speech (`a1_…`, `a2_…`) |
| `curated_<level>.json` | Bengali meanings, English glosses, corrected articles, plurals, verb forms and example sentences |
| `scrape_wiktionary.py` | Fetches the pages (50 per request, cached in `.cache/`) and writes the output |
| `test_scrape_wiktionary.py` | Parser tests, no network |

```bash
python3 scrape_wiktionary.py --level A1
python3 scrape_wiktionary.py --level A2
```

Output:

- `content-samples/vocabulary/<LEVEL>/<topic>.json` — one file per topic, valid against `vocabulary.schema.json`
- `web/apps/learner/public/data/vocabulary/<LEVEL>.json` — all entries in one file for the learner app

Headword conventions:

- Reflexive verbs are written with `sich` (`"sich freuen"`); the scraper looks up `freuen` and adds
  the pronouns (`freue mich`, `freust dich`, …).
- Part of speech keys: `noun`, `verb`, `adjective`, `adverb`, `conjunction`, `other`.

Every entry links to its Wiktionary page in `source`. Fields we wrote or corrected ourselves
(Bengali meanings, articles, plurals, verb forms, example sentences) are listed in
`needsReview` and should be checked by an editor.

The official Goethe-Institut word lists are copyrighted and are **not** copied; the
headword lists are our own selection of common words for each level.
