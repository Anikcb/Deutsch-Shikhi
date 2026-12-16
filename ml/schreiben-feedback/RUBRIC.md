# Schreiben feedback rubric

How Deutsch-Shikhi judges a learner's short German text, and what the feedback looks like.
The people who write or check training examples follow it, and the feedback model learns it.
Every rule marked **[checked]** is enforced by `check_feedback.py`, so the data and the model's
output are held to the same rules.

The rubric is our own. It judges the kinds of things the A1/A2 exams also care about (does the
text do its job, can a reader follow it, are the words and grammar right), but it copies no
exam's criteria, scales, tasks or model answers.

**Status: approved (December 2026).** Data is written against this version. A change means re-checking the data.

## 1. Scope

| Level | Kind | Register | Length | Points |
|---|---|---|---|---|
| A1 | `message`: a note, SMS or chat message | informal or formal | 20–40 words | 2–3 |
| A2 | `message` | informal or formal | 20–40 words | 3 |
| A2 | `email`: a short email or letter | informal or formal | 40–70 words | 3–4 |

Every task must match its row: level, kind, length and number of points **[checked]**.

Not covered yet: filling in forms (no free text to judge), B1 and above, and handwriting.

A **task** gives a situation (in German, English and Bengali) and 2–4 **points**: the
things the text must do, such as "say why you can't come" or "ask what it costs". Tasks are written by
Deutsch-Shikhi, never copied from an exam or textbook.

## 2. The four scores (0–3 each, 12 in total)

Judge the text **for its level**. An A1 text is not marked down for missing A2 grammar. It is
marked down only for what an A1 writer should get right.

### Task: did the text do what was asked?

Each point is **covered** (clearly done), **partly** (attempted but unclear or incomplete) or
**missing**. The score follows from the points **[checked]**:

| Score | Points |
|---|---|
| 3 | every point covered |
| 2 | at least ⅔ of the points' value (covered = 1, partly = ½) |
| 1 | at least ⅓ |
| 0 | less than ⅓ |

So with three points, one missing point gives 2, and two missing give 1.

**Too short:** under half the minimum length scores at most 1 **[checked]**, whatever the
points say. Too long costs nothing.

Content the task didn't ask for is fine. It doesn't count toward a point.

### Coherence: can a reader follow it?

| Score | Description |
|---|---|
| 3 | Sensible order; opening and closing fit the register; sentences are joined where it helps (und, aber, weil, dann; at A2 also deshalb, dass, wenn). |
| 2 | One weakness: missing or wrong-register opening or closing, or a list of short sentences that never connect. |
| 1 | Hard to follow in places, or several weaknesses. |
| 0 | No recognisable text, e.g. single words. |

**Register:**
- *Informal* means du, *Hallo / Liebe … / Lieber …*, *Viele Grüße / Liebe Grüße*.
- *Formal* means Sie, *Sehr geehrte Damen und Herren / Sehr geehrte Frau …*, *Mit freundlichen Grüßen*.
  *Liebe Frau … / Lieber Herr …* with Sie is also right for someone you know, such as a teacher.

A du/Sie mix-up is a `register` correction. A wrong opening or closing is both a correction and a coherence weakness.

### Vocabulary: are the words right and enough?

| Score | Description |
|---|---|
| 3 | Words fit the situation; enough range for the level. |
| 2 | Some repetition or a few wrong words; meaning still clear. |
| 1 | Very limited, or English/Bengali words used instead of German, or wrong words that get in the way. |
| 0 | Too little German to judge. |

### Accuracy: grammar and spelling

| Score | Description |
|---|---|
| 3 | No errors. Style notes allowed **[checked]**. |
| 2 | Errors, but the meaning is always clear. This is the usual score for a decent learner text. |
| 1 | Many errors (roughly more than one every 8 words), or any error that hides the meaning **[checked: a `meaning` error caps accuracy at 1]**. |
| 0 | The meaning is mostly lost. |

A text with any `error` or `meaning` correction cannot score 3 **[checked]**.

## 3. Corrections

Each correction has `original`, `corrected`, `type`, `severity` and `explain` (English + Bengali).

1. **Quote exactly.** `original` is copied from the answer, spelling mistakes and all
   **[checked]**. Line breaks and double spaces don't matter.
2. **Shortest clear span.** Quote just enough to show the mistake: *weil ich muss arbeiten*,
   not the whole sentence. Corrections must not overlap **[checked]**.
3. **One mistake per correction**, unless two sit in the same words.
4. **In order**, as they appear in the answer.
5. **Change something** **[checked]**, and make the change appear in `correctedText` **[checked]**.
6. **Don't correct what is right.** If a German would accept it, leave it, even if you would
   phrase it differently. A wrong "correction" teaches the learner a mistake. That is the worst
   thing feedback can do. If a different phrasing is clearly better, it is a `style` note, not an error.
7. **At most 15.** If there are more, keep `meaning` errors first, then `error`, then `style`. Mention in the summary that there were more.

### Severity

| Severity | Meaning |
|---|---|
| `meaning` | A reader would not understand, or would misunderstand. |
| `error` | Wrong, but the meaning is clear. |
| `style` | Correct, but a German would usually say it differently. |

### Corrected text

`correctedText` is the answer with every correction applied and **nothing else changed**
**[checked: no corrections means the text must be unchanged]**. Missing task points are not
written in: the corrected text shows the learner's own text, fixed.

### Error types

The `type` names the mistake and points to the lesson that practises it. The notes say why
Bengali speakers often make it; they help when writing explanations.

| Type | Example | Often because | Practise (lesson slug) |
|---|---|---|---|
| `verb-position` | *Morgen ich gehe* → *Morgen gehe ich*; *weil ich muss arbeiten* → *weil ich arbeiten muss* | Bengali puts the verb last, English keeps subject-verb; German verb-second and verb-final follow neither. | `word-order-and-questions` (A1), `weil-and-dass` (A2) |
| `verb-form` | *ich arbeitet* → *ich arbeite*; *er haben* → *er hat* | Bengali verbs change by person, but differently from German verbs. | `regular-verbs-present`, `personal-pronouns-and-sein` |
| `perfect` | *ich habe gegangen* → *ich bin gegangen* | Choosing *sein* or *haben*; the participle at the end. | `perfect-tense` |
| `separable-verb` | *ich anrufe dich* → *ich rufe dich an* | The prefix goes to the end. | `separable-verbs` |
| `article` | *das Hund* → *der Hund*; missing *ein* | Bengali has no grammatical gender and no articles like these. | `articles-ein-kein` |
| `case` | *ich habe ein Bruder* → *einen Bruder*; *mit der Freund* → *dem Freund* | Bengali case endings don't map onto German ones. | `accusative` (A1), `dative` (A2) |
| `preposition` | *in Montag* → *am Montag*; *ich gehe zu Hause* → *nach Hause* | Bengali uses postpositions; English prepositions differ. | `two-way-prepositions` (A2) |
| `plural` | *zwei Kind* → *zwei Kinder* | Bengali often leaves the plural unmarked after numbers. | `plural` |
| `adjective-ending` | *mit freundliche Grüßen* → *freundlichen* | (no lesson yet) | none |
| `pronoun` | *ich treffe er* → *ihn*; missing *mich/sich* | Reflexive verbs and object pronouns. | `personal-pronouns-and-sein`, `reflexive-verbs` (A2) |
| `negation` | *ich habe nicht Zeit* → *keine Zeit* | *kein* vs *nicht*. | `articles-ein-kein` |
| `capitalisation` | *das haus* → *das Haus* | Every German noun is capitalised; Bengali script has no capitals. | none |
| `spelling` | *Wochenente* → *Wochenende* | Umlauts, ß, sounds Bengali writes differently. | none |
| `word-choice` | *Ich will Lehrer bekommen* → *Ich will Lehrer werden* | Word-for-word translation and false friends (*bekommen* ≠ "become"). | none |
| `missing-word` | *Ich gehe Kino* → *ins Kino* | Bengali can drop words German needs. | (by the missing word) |
| `extra-word` | *Ich bin müde sein* → *Ich bin müde* | | none |
| `register` | *Sehr geehrte Frau Becker, hast du …* → *haben Sie …* | du/Sie, greetings and closings. | none |
| `punctuation` | missing comma before *weil / dass* | German puts a comma before subordinate clauses. | `weil-and-dass` (A2) |

## 4. Points, praise, summary, practice

- **`points`**: one status per task point, in the task's order **[checked]**.
- **`praise`**: one concrete thing done well, such as "the closing fits a formal email". Never
  generic ("good job").
- **`summary`**: two or three sentences, covering how the text works overall and **the one thing to work on
  first**, usually the most frequent or most serious mistake type.
- **`practice`**: 0–2 grammar lessons that match the main mistakes. They must be real lessons
  **[checked]** at or below the task's level **[checked]**. Leave the list empty if no lesson fits.
- **Scores** each come with a one-sentence `reason`.

### Languages

Every explanation is given in **English and Bengali** **[checked: each field is in its own script, and the Bengali has no Devanagari (Hindi) letters]**.

An explanation's grammar rule must be true and must fit the quote **[checked by `explain_check.py` for the claims a program can verify: "after weil/dass/ob/wenn the verb goes to the end" only when the quote has that word, and never "comes second"; a preposition's case (two-way prepositions never *always* take one case); "X becomes X"; ein becomes only einen/einem/einer/eines; noun genders for common nouns and -ung/-heit/-chen endings, and einen only with masculine nouns; real separable prefixes; real modal verbs; no Perfekt with sein for reflexive verbs; "use Sie/du" only when the fix has that form; real reflexive pronouns; capitalisation fixes change only capitals, spelling fixes keep the word]**. Claims it cannot verify pass, so a reviewer still reads every explanation.
The Bengali speaks to the learner politely, with **আপনি**, as the rest of the app does. It explains rather than
translates word for word. Grammar terms stay German (Akkusativ, Perfekt) with a Bengali explanation
the first time.

## 5. Review

Every example carries a `review` block:

| Field | Values | Who |
|---|---|---|
| `german` | `draft` → `teacher-checked` | A German teacher checks points, scores, corrections and the corrected text. |
| `bengali` | `draft` → `native-checked` | A native Bengali speaker checks every Bengali field. |
| `notes` | free text | Anything the reviewer wants recorded. |

Only examples with `german: teacher-checked` may go into the **test set**. Every example the model
is trained on needs at least a spot check by a teacher.
