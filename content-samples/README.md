# Content samples

Sample content used for development and as the reference format for imports.

## Vocabulary

`vocabulary/<LEVEL>/<NN>-<topic>.json` — each file is an array of entries that must
validate against [`vocabulary/vocabulary.schema.json`](vocabulary/vocabulary.schema.json).
The number sets the learning order: the Content service imports a level's files in
name order, and new review sessions follow it (`01-begruessung-und-kontakt.json` first).

| Field | Required | Notes |
| --- | --- | --- |
| `word` | yes | German headword, without article |
| `article` | nouns | `der`, `die` or `das` |
| `plural` | nouns | `null` when there is no plural |
| `pluralOnly` | no | `true` for words like *Eltern* |
| `partOfSpeech` | yes | `noun`, `verb`, `adjective`, … |
| `level` | yes | `A1` … `C2` |
| `topic` | yes | German topic name, e.g. `Familie` |
| `meanings.bn` / `meanings.en` | `bn` yes | Bengali meaning is required, English optional |
| `examples[]` | no | `de` + `bn` required, `en` optional |
| `verb` | verbs | auxiliary, six present-tense forms, Präteritum, Partizip II, optional separable prefix |
| `audio` | no | media asset id, filled after import |

The Content service import (milestone M3) validates every entry against this
schema and reports errors by file and index.
