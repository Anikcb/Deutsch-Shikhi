"""Checks Schreiben feedback against the format and the rubric (RUBRIC.md).

Used three ways:
  * on the worked examples and training data, so drafts that break a rule never get in;
  * on a feedback model's output during evaluation (same rules, same messages);
  * from the command line:  python check_feedback.py [example.json …]   (default: examples/ and data/)

JSON Schema checks the shape; the functions here check what a schema cannot: that corrections
quote the answer, that the corrected text really applies them, that scores follow the rubric, and
(through explain_check.py) that each explanation's grammar claims are true and fit the quote.
"""

from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from jsonschema import Draft202012Validator

HERE = Path(__file__).parent
SCHEMA = json.loads((HERE / "schreiben.schema.json").read_text(encoding="utf-8"))
GRAMMAR_DIR = HERE.parent.parent / "content-samples" / "grammar"
TASKS_DIR = HERE / "tasks"

# The scope table in RUBRIC.md: (level, kind) -> (words min, words max, fewest points, most points).
SCOPE = {
    ("A1", "message"): (20, 40, 2, 3),
    ("A2", "message"): (20, 40, 3, 3),
    ("A2", "email"): (40, 70, 3, 4),
}

LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]
BENGALI = re.compile(r"[ঀ-৿]")
# Devanagari (Hindi) letters, but not the dandas U+0964/U+0965, which Bengali uses as full stops.
DEVANAGARI = re.compile(r"[\u0900-\u0963\u0966-\u097F]")


def _validator(ref: str) -> Draft202012Validator:
    return Draft202012Validator({"$ref": ref, "$defs": SCHEMA["$defs"]})


EXAMPLE_VALIDATOR = Draft202012Validator(SCHEMA)
TASK_VALIDATOR = _validator("#/$defs/task")
FEEDBACK_VALIDATOR = _validator("#/$defs/feedback")


@dataclass(frozen=True)
class Problem:
    code: str
    message: str

    def __str__(self) -> str:
        return f"{self.code}: {self.message}"


def normalise(text: str) -> str:
    """Collapse every run of whitespace to one space, so line breaks never break a quote."""
    return re.sub(r"\s+", " ", text).strip()


def word_count(text: str) -> int:
    """Words as a reader counts them: tokens with at least one letter or digit."""
    return sum(1 for token in text.split() if re.search(r"\w", token))


def task_score(points: list[str]) -> int:
    """Task score from the point statuses (RUBRIC.md, "Task"): covered 1, partly ½, missing 0.

    3 = everything covered; 2 = at least two thirds; 1 = at least one third; 0 = less.
    Integer maths: with c covered and p partly of n points, the share is (2c + p) / 2n.
    """
    n = len(points)
    if n == 0:
        return 0
    half_points = 2 * points.count("covered") + points.count("partly")
    if half_points == 2 * n:
        return 3
    if 3 * half_points >= 4 * n:
        return 2
    if 3 * half_points >= 2 * n:
        return 1
    return 0


def load_grammar_slugs(grammar_dir: Path = GRAMMAR_DIR) -> dict[str, str]:
    """slug -> level for every grammar lesson in content-samples/grammar/<level>/*.json."""
    slugs: dict[str, str] = {}
    for path in sorted(grammar_dir.glob("*/*.json")):
        lesson = json.loads(path.read_text(encoding="utf-8"))
        slugs[lesson["slug"]] = path.parent.name
    return slugs


def _schema_problems(validator: Draft202012Validator, data: object) -> list[Problem]:
    problems = []
    for error in sorted(validator.iter_errors(data), key=lambda e: list(e.absolute_path)):
        where = "/".join(str(p) for p in error.absolute_path) or "(top)"
        problems.append(Problem("schema", f"{where}: {error.message}"))
    return problems


def _texts(feedback: dict) -> list[tuple[str, dict]]:
    """Every English + Bengali pair in the feedback, with where it sits."""
    pairs = [(f"scores/{name}/reason", s["reason"]) for name, s in feedback["scores"].items()]
    pairs += [(f"corrections/{i}/explain", c["explain"]) for i, c in enumerate(feedback["corrections"])]
    pairs += [("praise", feedback["praise"]), ("summary", feedback["summary"])]
    return pairs


def check(task: dict, answer: str, feedback: dict, grammar_slugs: dict[str, str]) -> list[Problem]:
    """All problems with one piece of feedback on one answer. An empty list means it passes."""
    problems = _schema_problems(FEEDBACK_VALIDATOR, feedback)
    if problems:
        return problems  # The other rules assume the shape is right.

    from explain_check import explanation_problems  # Here, because explain_check imports this module.

    add = lambda code, message: problems.append(Problem(code, message))  # noqa: E731
    text = normalise(answer)
    corrected_text = normalise(feedback["correctedText"])
    corrections = feedback["corrections"]
    scores = {name: s["score"] for name, s in feedback["scores"].items()}

    # Points and the task score.
    points = feedback["points"]
    if len(points) != len(task["points"]):
        add("points-count", f"{len(points)} point statuses for {len(task['points'])} task points")
    else:
        expected = task_score(points)
        words, minimum = word_count(answer), task["words"]["min"]
        too_short = 2 * words < minimum  # Under half the minimum length.
        if too_short:
            expected = min(expected, 1)
        if too_short and scores["task"] > 1:
            add("too-short", f"{words} words for a {minimum}-word minimum: task score at most 1")
        elif scores["task"] != expected:
            add("task-score", f"task score {scores['task']}, but the points {points} give {expected}")

    # Corrections: quoted from the answer, not overlapping, really applied.
    used: list[tuple[int, int]] = []
    for i, c in enumerate(corrections):
        original, fixed = normalise(c["original"]), normalise(c["corrected"])
        if original == fixed:
            add("no-change", f"correction {i}: '{original}' is not changed")
        starts = [m.start() for m in re.finditer(re.escape(original), text)]
        if not starts:
            add("original-not-in-answer", f"correction {i}: '{original}' is not in the answer")
        else:
            free = [s for s in starts if all(s + len(original) <= a or s >= b for a, b in used)]
            if free:
                used.append((free[0], free[0] + len(original)))
            else:
                add("overlap", f"correction {i}: '{original}' overlaps another correction")
        if fixed not in corrected_text:
            add("corrected-not-in-text", f"correction {i}: '{fixed}' is not in correctedText")
        for p in explanation_problems(c):
            add(p.code, f"correction {i}: {p.message}")
    if not corrections and corrected_text != text:
        add("text-changed-without-correction", "correctedText differs from the answer but lists no corrections")

    # Accuracy follows the corrections.
    severities = {c["severity"] for c in corrections}
    if "meaning" in severities and scores["accuracy"] > 1:
        add("accuracy-score", "an error hides the meaning, so accuracy is at most 1")
    elif not severities & {"meaning", "error"} and scores["accuracy"] != 3:
        add("accuracy-score", "no errors (style notes only), so accuracy must be 3")
    elif severities & {"meaning", "error"} and scores["accuracy"] == 3:
        add("accuracy-score", "the answer has errors, so accuracy cannot be 3")

    # Practice lessons exist and are not above the task's level.
    for slug in feedback["practice"]:
        level = grammar_slugs.get(slug)
        if level is None:
            add("practice-slug", f"no grammar lesson '{slug}'")
        elif LEVELS.index(level) > LEVELS.index(task["level"]):
            add("practice-level", f"'{slug}' is an {level} lesson, above the task's {task['level']}")

    # Each language in its own field.
    for where, pair in _texts(feedback):
        if not BENGALI.search(pair["bn"]):
            add("bn-script", f"{where}/bn has no Bengali text")
        if DEVANAGARI.search(pair["bn"]):
            add("bn-devanagari", f"{where}/bn contains Devanagari (Hindi) letters")
        if BENGALI.search(pair["en"]):
            add("en-script", f"{where}/en contains Bengali")

    return problems


def check_task(task: dict) -> list[Problem]:
    """Problems with one writing task: its shape, the scope table in RUBRIC.md, and its scripts."""
    problems = _schema_problems(TASK_VALIDATOR, task)
    if problems:
        return problems
    add = lambda code, message: problems.append(Problem(code, message))  # noqa: E731
    level, kind = task["level"], task["kind"]

    if not task["id"].startswith(f"{level.lower()}-{kind}-"):
        add("task-id", f"id '{task['id']}' does not start with {level.lower()}-{kind}-")
    scope = SCOPE.get((level, kind))
    if scope is None:
        add("task-scope", f"{level} {kind} is not in the scope table")
    else:
        low, high, fewest, most = scope
        words = task["words"]
        if (words["min"], words["max"]) != (low, high):
            add("task-words", f"{level} {kind} is {low}–{high} words, not {words['min']}–{words['max']}")
        if not fewest <= len(task["points"]) <= most:
            add("task-points", f"{level} {kind} has {fewest}–{most} points, not {len(task['points'])}")

    texts = [("situation", task["situation"])] + [(f"points/{i}", p) for i, p in enumerate(task["points"])]
    for where, text in texts:
        if not BENGALI.search(text["bn"]):
            add("bn-script", f"{where}/bn has no Bengali text")
        for lang in ("de", "en"):
            if BENGALI.search(text[lang]):
                add(f"{lang}-script", f"{where}/{lang} contains Bengali")
    return problems


def example_paths(base: Path = HERE) -> list[Path]:
    """Every example: the worked ones in examples/, then the data in data/<task-id>/."""
    return sorted(base.glob("examples/*.json")) + sorted(base.glob("data/**/*.json"))


def load_tasks(tasks_dir: Path = TASKS_DIR) -> dict[str, dict]:
    """task id -> task for every tasks/*.json."""
    tasks = {}
    for path in sorted(tasks_dir.glob("*.json")):
        task = json.loads(path.read_text(encoding="utf-8"))
        tasks[task["id"]] = task
    return tasks


def task_mismatch(task: dict, tasks: dict[str, dict]) -> Problem | None:
    """An example must carry its task exactly as tasks/<id>.json has it."""
    known = tasks.get(task.get("id"))
    if known is None:
        return Problem("task-unknown", f"no task file tasks/{task.get('id')}.json")
    if known != task:
        return Problem("task-changed", f"the task differs from tasks/{task['id']}.json")
    return None


def check_file(path: Path, grammar_slugs: dict[str, str], tasks: dict[str, dict] | None = None) -> list[Problem]:
    """Problems with one example file (task + answer + feedback + review).

    With `tasks` (from load_tasks), the example's task must also match its task file.
    """
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    problems = _schema_problems(EXAMPLE_VALIDATOR, data)
    if problems:
        return problems
    if tasks is not None:
        mismatch = task_mismatch(data["task"], tasks)
        if mismatch:
            return [mismatch]
    w = data["task"]["words"]
    if w["min"] > w["max"]:
        return [Problem("schema", f"task/words: min {w['min']} is above max {w['max']}")]
    return check(data["task"], data["answer"], data["feedback"], grammar_slugs)


def main(argv: list[str]) -> int:
    paths = [Path(a) for a in argv] or example_paths()
    slugs, tasks = load_grammar_slugs(), load_tasks()
    failed = 0
    for path in paths:
        problems = check_file(path, slugs, tasks)
        if problems:
            failed += 1
            print(f"✗ {path}")
            for p in problems:
                print(f"    {p}")
        else:
            print(f"✓ {path}")
    print(f"\n{len(paths) - failed} of {len(paths)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
