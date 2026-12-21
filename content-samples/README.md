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

## Grammar, listening, reading and speaking lessons, and mock exams

`grammar/`, `listening/`, `reading/`, `speaking/` and `tests/<LEVEL>/<NN>-<slug>.json` hold one lesson
per file and must validate against [`grammar/grammar.schema.json`](grammar/grammar.schema.json)
and [`listening/listening.schema.json`](listening/listening.schema.json). As with vocabulary,
the number sets the order within a level, and the Content service imports them on startup in
Development (`Content:LessonsDirectory` points at this folder).

- **Grammar:** `title`, `summary`, then `blocks` (`text`, `tip`, `table`, `examples`) and at
  least three `exercises` (`choice` with an `answer` index, or `fill` with a `___` gap and
  accepted `answers`). Every explanation has `en` and `bn`; German may be marked `**bold**`.
- **Listening:** a `situation`, `speakers` (each with a `female` or `male` voice), the
  `lines` of the dialogue (`de`, `en`, `bn`) and multiple-choice `questions`. The learner app
  reads the lines aloud with the browser's German voices, so no audio files are needed.

- **Reading:** `reading/<LEVEL>/<NN>-<slug>.json` against [`reading/reading.schema.json`](reading/reading.schema.json).
  A `textType` (`email`, `message`, `notice`, `ad`, `story`, `postcard`, `schedule`), the
  `paragraphs` of the text (`de`, `en`, `bn`; `\n` breaks a line, e.g. on a notice), the
  `words` a learner can tap (`forms` as spelled in the text, the dictionary `word`, optional
  `article`, its `level`, `en` and `bn`) and multiple-choice `questions` (Richtig/Falsch is a
  question with those two options). The app shows how many key words belong to each level.

- **Speaking:** `speaking/<LEVEL>/<NN>-<slug>.json` against [`speaking/speaking.schema.json`](speaking/speaking.schema.json).
  The `part` of the exam (Teil 1, 2 or 3), an `instruction`, useful `phrases` and the `cards`. A card
  has a `task`, the `cues` printed on it and/or what the `partner` says first, a `model` answer
  sentence by sentence and the `checks` learners tick for their own answer.

- **Mock exams:** `tests/<LEVEL>/<NN>-<slug>.json` against [`tests/tests.schema.json`](tests/tests.schema.json).
  The `minutes` for each skill, the `parts` (Teil 1, 2, 3 of `listening`, `reading`, `writing` and
  `speaking`) with their `tasks`, and the `questions`, each naming the `task` it is about: `choice`,
  or `fill` for a gap in a form. A task has `lines` to read aloud or `texts`. A message to write and
  a speaking card have no question: they have a `model` answer and `checks` with `points`, and the
  learner compares and ticks. In a full A1 exam every skill is worth 15 points.

The import also checks what the schema cannot: an `answer` must point at an option, a line's
`speaker` must be listed, every form of a reading word must be a word of its text and belong to
one entry only, every exam question must name a known task, every exam task needs a question or `checks` (not both), every exam skill needs its `minutes`, slugs are unique per kind and a lesson sits in its level's folder.

All lessons here are written for Deutsch-Shikhi. Do not copy Goethe, telc, ÖSD or DW (Nicos
Weg) material into them. Bengali text marked `"needsReview": ["bn"]` still needs a native
speaker to check it.

