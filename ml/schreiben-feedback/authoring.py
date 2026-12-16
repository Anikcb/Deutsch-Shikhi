"""Helper for writing examples: turns a compact draft into a full example and saves it.

A person (or Claude) writing an example decides the points, scores, corrections and texts.
This computes the rest, which is easy to get wrong by hand:
  * correctedText: the answer with every correction applied in order, nothing else changed;
  * the task score: from the point statuses and the too-short rule (RUBRIC.md, "Task").
write_example saves a file only if it passes check_feedback.py.

Once written, the JSON file is the source of truth: reviewers edit the JSON, not the draft.
"""

from __future__ import annotations

import json
from pathlib import Path

from check_feedback import check_file, load_grammar_slugs, load_tasks, task_score, word_count


def apply_corrections(answer: str, corrections: list[dict]) -> str:
    """Replace each `original` with `corrected`, in order, each one after the previous."""
    out, cursor = answer, 0
    for c in corrections:
        start = out.find(c["original"], cursor)
        if start < 0:
            raise ValueError(f"'{c['original']}' is not in the answer after position {cursor}")
        out = out[:start] + c["corrected"] + out[start + len(c["original"]):]
        cursor = start + len(c["corrected"])
    return out


def _text(pair: tuple[str, str]) -> dict:
    en, bn = pair
    return {"en": en, "bn": bn}


def make_example(task, answer, points, scores, corrections, praise, summary, practice, notes=None) -> dict:
    """scores: {"task": (en, bn), "coherence"|"vocabulary"|"accuracy": (score, en, bn)}.
    corrections: [(original, corrected, type, severity, en, bn), ...] in answer order."""
    fixes = [
        {"original": o, "corrected": c, "type": t, "severity": s, "explain": {"en": en, "bn": bn}}
        for o, c, t, s, en, bn in corrections
    ]
    score = task_score(points)
    if 2 * word_count(answer) < task["words"]["min"]:
        score = min(score, 1)
    feedback = {
        "version": 1,
        "points": list(points),
        "scores": {
            "task": {"score": score, "reason": _text(scores["task"])},
            **{
                name: {"score": scores[name][0], "reason": _text(scores[name][1:])}
                for name in ("coherence", "vocabulary", "accuracy")
            },
        },
        "corrections": fixes,
        "correctedText": apply_corrections(answer, fixes),
        "praise": _text(praise),
        "summary": _text(summary),
        "practice": list(practice),
    }
    review = {"german": "draft", "bengali": "draft"}
    if notes:
        review["notes"] = notes
    return {"task": task, "answer": answer, "feedback": feedback, "review": review}


def write_example(example: dict, path: Path) -> None:
    """Save the example, but only if it passes every check; otherwise raise ValueError."""
    path = Path(path)
    tmp = path.with_suffix(".tmp")
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp.write_text(json.dumps(example, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        problems = check_file(tmp, load_grammar_slugs(), load_tasks())
    finally:
        content = tmp.read_text(encoding="utf-8")
        tmp.unlink()
    if problems:
        raise ValueError(f"{path}: " + "; ".join(str(p) for p in problems))
    path.write_text(content, encoding="utf-8")
