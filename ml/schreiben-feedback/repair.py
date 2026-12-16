"""Repairs the mechanical rule breaks in a feedback model's output.

The first trained model (Kaggle run 1) found many real errors but broke rules a program can fix:
corrections that change nothing, invented correction types and lesson slugs, quotes that are not in
the answer, a corrected text that does not match its corrections, and scores that do not follow
the rubric. repair() fixes exactly those and nothing else:

  * a correction is dropped if it changes nothing, its explanation states a false or unfitting
    rule (explain_check.py), its quote is not in the answer, or it overlaps an earlier one; the
    rest are put in answer order;
  * an invented correction type becomes the rubric type it means (else word-choice);
  * correctedText is rebuilt from the answer and the kept corrections;
  * lesson slugs are mapped to real lessons, or dropped if unknown or above the task's level,
    and at most two stay;
  * the task score is recomputed from the points, and accuracy is brought in line with the
    corrections (RUBRIC.md).

It never writes German, English or Bengali text, so what it cannot fix (Hindi words in the Bengali,
a missing field, the wrong number of points) is left for check_feedback.py to reject.

    from repair import repair
    fixed, fixes = repair(task, answer, feedback, grammar_slugs)   # fixes: list of codes
"""

from __future__ import annotations

import copy
import re

from check_feedback import LEVELS, SCHEMA, normalise, task_score, word_count
from explain_check import explanation_problems

TYPES = SCHEMA["$defs"]["correction"]["properties"]["type"]["enum"]
STATUSES = SCHEMA["$defs"]["feedback"]["properties"]["points"]["items"]["enum"]
MAX_PRACTICE = SCHEMA["$defs"]["feedback"]["properties"]["practice"]["maxItems"]

# Names the model invented for a rubric type (seen in run 1 or close to it).
TYPE_ALIASES = {
    "word-order": "verb-position",
    "verb-order": "verb-position",
    "capitalization": "capitalisation",
    "missing-article": "article",
    "gender": "article",
    "verb-ending": "verb-form",
    "conjugation": "verb-form",
    "tense": "verb-form",
    "adjective": "adjective-ending",
    "comparison": "word-choice",
    "vocabulary": "word-choice",
}

# Names the model invented for a real lesson.
SLUG_ALIASES = {
    "regular-verbs": "regular-verbs-present",
    "present-tense": "regular-verbs-present",
    "word-order": "word-order-and-questions",
    "questions": "word-order-and-questions",
    "articles": "articles-ein-kein",
    "perfect": "perfect-tense",
    "weil-dass": "weil-and-dass",
    "comparatives": "comparison",
}


def _locate(answer: str, quote: str, used: list[tuple[int, int]]) -> tuple[int, int] | None:
    """Where a quote sits in the raw answer (any whitespace matches any whitespace), first free place."""
    words = quote.split()
    if not words:
        return None
    pattern = r"\s+".join(re.escape(w) for w in words)
    for m in re.finditer(pattern, answer):
        if all(m.end() <= a or m.start() >= b for a, b in used):
            return m.span()
    return None


def _is_correction(c: object) -> bool:
    return isinstance(c, dict) and isinstance(c.get("original"), str) and isinstance(c.get("corrected"), str)


def _repair_corrections(answer: str, fb: dict, add) -> None:
    corrections = fb.get("corrections")
    if not isinstance(corrections, list) or not all(_is_correction(c) for c in corrections):
        return  # Malformed: leave it to the schema check.

    kept: list[tuple[tuple[int, int], dict]] = []
    used: list[tuple[int, int]] = []
    for c in corrections:
        if normalise(c["original"]) == normalise(c["corrected"]):
            add("no-change")
            continue
        if isinstance(c.get("type"), str) and c["type"] not in TYPES:
            c["type"] = TYPE_ALIASES.get(c["type"], "word-choice")
            add("type")
        if explanation_problems(c):
            add("false-rule")
            continue
        if _locate(answer, c["original"], []) is None:
            add("original-not-in-answer")
            continue
        span = _locate(answer, c["original"], used)
        if span is None:
            add("overlap")
            continue
        used.append(span)
        kept.append((span, c))

    ordered = sorted(kept, key=lambda item: item[0][0])
    if ordered != kept:
        add("order")
    fb["corrections"] = [c for _, c in ordered]

    rebuilt = answer
    for (start, end), c in reversed(ordered):
        rebuilt = rebuilt[:start] + c["corrected"] + rebuilt[end:]
    current = fb.get("correctedText")
    if not isinstance(current, str) or normalise(current) != normalise(rebuilt):
        fb["correctedText"] = rebuilt
        add("corrected-text")


def _repair_practice(task: dict, fb: dict, grammar_slugs: dict[str, str], add) -> None:
    practice = fb.get("practice")
    if not isinstance(practice, list):
        return
    task_level = LEVELS.index(task["level"])
    kept: list[str] = []
    for slug in practice:
        if not isinstance(slug, str):
            continue
        slug = SLUG_ALIASES.get(slug, slug) if slug not in grammar_slugs else slug
        level = grammar_slugs.get(slug)
        if level is None or LEVELS.index(level) > task_level or slug in kept:
            continue
        kept.append(slug)
    kept = kept[:MAX_PRACTICE]
    if kept != practice:
        fb["practice"] = kept
        add("practice")


def _set_score(fb: dict, name: str, value: int, add) -> None:
    fb["scores"][name]["score"] = value
    add(f"{name}-score")


def _repair_scores(task: dict, answer: str, fb: dict, add) -> None:
    scores = fb.get("scores")
    if not isinstance(scores, dict):
        return
    score = lambda name: (scores.get(name) or {}).get("score") if isinstance(scores.get(name), dict) else None  # noqa: E731

    points = fb.get("points")
    if (isinstance(points, list) and len(points) == len(task["points"])
            and all(p in STATUSES for p in points) and type(score("task")) is int):
        expected = task_score(points)
        if 2 * word_count(answer) < task["words"]["min"]:
            expected = min(expected, 1)
        if score("task") != expected:
            _set_score(fb, "task", expected, add)

    corrections = fb.get("corrections")
    if type(score("accuracy")) is int and isinstance(corrections, list) and all(isinstance(c, dict) for c in corrections):
        severities = {c.get("severity") for c in corrections}
        accuracy = score("accuracy")
        if "meaning" in severities:
            expected = min(accuracy, 1)
        elif "error" in severities:
            expected = min(accuracy, 2)
        else:
            expected = 3
        if accuracy != expected:
            _set_score(fb, "accuracy", expected, add)


def repair(task: dict, answer: str, feedback: object, grammar_slugs: dict[str, str]) -> tuple[object, list[str]]:
    """The feedback with its mechanical rule breaks fixed, and the codes of what was fixed.

    Never changes its input; feedback that is not a JSON object comes back as it is.
    """
    if not isinstance(feedback, dict):
        return feedback, []
    fb = copy.deepcopy(feedback)
    fixes: list[str] = []
    add = lambda code: fixes.append(code) if code not in fixes else None  # noqa: E731

    _repair_corrections(answer, fb, add)
    _repair_practice(task, fb, grammar_slugs, add)
    _repair_scores(task, answer, fb, add)
    return fb, fixes
