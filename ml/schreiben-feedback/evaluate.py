"""Scores model feedback against the reference feedback.

    python evaluate.py --split valid --baseline no-change
    python evaluate.py --split valid --predictions build/preds-<model>.jsonl [--report report.json] [--repair]

Predictions are JSONL, one line per example: {"id": "data/a2-email-006/03", "output": "<raw model text>"}.
The id is the example's path without ".json"; predict.py writes this format. A missing id counts
as an empty (failed) output, so a model can never look better by skipping hard examples.

What is measured (every rate is over all examples, so a failed output counts as wrong):
  * parsed: the output contains one JSON object.
  * valid: that object passes check_feedback.py (schema and rubric rules) for this answer.
  * scores: per score, exact agreement, agreement within one point, and the mean absolute error
    (the error only over outputs that gave that score).
  * points: share of task-point statuses that match.
  * corrections: precision, recall and F1. A predicted correction matches a reference one if
    their quotes overlap in the answer (one to one). Style notes are optional, so they are left
    out on both sides; a real error labelled "style" therefore counts as missed.
  * meaning_recall: share of the reference's meaning errors that were caught. These matter most.
  * corrected_text_exact: the corrected text equals the reference's, ignoring line breaks.
  * false_rules: share of all predicted corrections whose explanation states a false or unfitting
    grammar rule (explain_check.py). A learner trusts the rule, so this should be zero.

With --repair, each output is first passed through repair.py (as the app would do) and the report
also gives the share of outputs it changed and how often each fix was needed.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from build_dataset import assign_splits
from check_feedback import check, example_paths, load_grammar_slugs, normalise, task_score, word_count
from explain_check import explanation_problems
from repair import repair as repair_feedback

HERE = Path(__file__).parent
SCORES = ("task", "coherence", "vocabulary", "accuracy")
BASELINES = ("no-change",)


# ---------------------------------------------------------------- reading model output

def parse_output(text: str) -> dict | None:
    """The JSON object in a model's output, allowing code fences and chatter around it."""
    if not isinstance(text, str):
        return None
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        return None
    try:
        value = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def _score_of(feedback: dict, name: str) -> int | None:
    try:
        value = feedback["scores"][name]["score"]
    except (KeyError, TypeError):
        return None
    return value if type(value) is int and 0 <= value <= 3 else None


def _real_corrections(feedback: dict) -> list[dict]:
    """Corrections that claim an error (not style notes), skipping anything malformed."""
    items = feedback.get("corrections")
    if not isinstance(items, list):
        return []
    return [
        c for c in items
        if isinstance(c, dict) and isinstance(c.get("original"), str) and c.get("severity") != "style"
    ]


def _spans(text: str, corrections: list[dict]) -> list[tuple[int, int] | None]:
    """Where each quote sits in the (normalised) answer: the first place not already taken."""
    used: list[tuple[int, int]] = []
    spans: list[tuple[int, int] | None] = []
    for c in corrections:
        quote = normalise(c["original"])
        span = None
        if quote:
            for m in re.finditer(re.escape(quote), text):
                s, e = m.start(), m.start() + len(quote)
                if all(e <= a or s >= b for a, b in used):
                    span = (s, e)
                    used.append(span)
                    break
        spans.append(span)
    return spans


def _overlap(a: tuple[int, int], b: tuple[int, int]) -> bool:
    return a[0] < b[1] and b[0] < a[1]


# ---------------------------------------------------------------- scoring

def score_one(example: dict, output: str, grammar_slugs: dict[str, str], repair: bool = False) -> dict:
    """Compare one model output with one reference example. Never raises on bad output.

    With repair, the output is scored after repair.py has fixed its mechanical rule breaks.
    """
    task, answer, ref = example["task"], example["answer"], example["feedback"]
    feedback = parse_output(output)
    repairs: list[str] = []
    if repair and feedback is not None:
        feedback, repairs = repair_feedback(task, answer, feedback, grammar_slugs)
    problems = (
        sorted({p.code for p in check(task, answer, feedback, grammar_slugs)})
        if feedback is not None else ["unparsed"]
    )
    fb = feedback or {}

    scores = {name: (_score_of(fb, name), ref["scores"][name]["score"]) for name in SCORES}

    predicted_points = fb.get("points") if isinstance(fb.get("points"), list) else []
    points_right = sum(p == r for p, r in zip(predicted_points, ref["points"]))

    text = normalise(answer)
    refs = _real_corrections(ref)
    preds = _real_corrections(fb)
    ref_spans, pred_spans = _spans(text, refs), _spans(text, preds)
    matched: set[int] = set()
    tp = 0
    for span in pred_spans:
        if span is None:
            continue
        hit = next((i for i, r in enumerate(ref_spans) if i not in matched and r and _overlap(span, r)), None)
        if hit is not None:
            matched.add(hit)
            tp += 1
    meaning = [i for i, c in enumerate(refs) if c["severity"] == "meaning"]

    all_predicted = fb.get("corrections") if isinstance(fb.get("corrections"), list) else []
    rules = [c for c in all_predicted if isinstance(c, dict)]

    corrected = fb.get("correctedText")
    return {
        "parsed": feedback is not None,
        "valid": feedback is not None and not problems,
        "problems": problems,
        "repairs": repairs,
        "scores": scores,
        "points_right": points_right,
        "points_total": len(ref["points"]),
        "tp": tp,
        "fp": len(preds) - tp,
        "fn": len(refs) - tp,
        "meaning_found": sum(i in matched for i in meaning),
        "meaning_total": len(meaning),
        "rules_false": sum(bool(explanation_problems(c)) for c in rules),
        "rules_total": len(rules),
        "corrected_exact": isinstance(corrected, str) and normalise(corrected) == normalise(ref["correctedText"]),
    }


def _share(part: int, whole: int) -> float | None:
    return part / whole if whole else None


def aggregate(results: list[dict]) -> dict:
    """The report over many examples. Failed outputs count as wrong, never as skipped."""
    n = len(results)
    scores = {}
    for name in SCORES:
        pairs = [r["scores"][name] for r in results]
        given = [(p, ref) for p, ref in pairs if p is not None]
        scores[name] = {
            "exact": _share(sum(p == ref for p, ref in given), n),
            "within_one": _share(sum(abs(p - ref) <= 1 for p, ref in given), n),
            "mae": _share(sum(abs(p - ref) for p, ref in given), len(given)),
        }
    tp, fp, fn = (sum(r[k] for r in results) for k in ("tp", "fp", "fn"))
    precision, recall = _share(tp, tp + fp), _share(tp, tp + fn)
    if precision and recall:
        f1 = 2 * precision * recall / (precision + recall)
    else:
        f1 = 0.0 if (tp + fp + fn) else None
    false_rules = sum(r.get("rules_false", 0) for r in results)
    rules_total = sum(r.get("rules_total", 0) for r in results)
    return {
        "n": n,
        "parsed": _share(sum(r["parsed"] for r in results), n),
        "valid": _share(sum(r["valid"] for r in results), n),
        "scores": scores,
        "points": _share(sum(r["points_right"] for r in results), sum(r["points_total"] for r in results)),
        "corrections": {"precision": precision, "recall": recall, "f1": f1, "tp": tp, "fp": fp, "fn": fn},
        "meaning_recall": _share(sum(r["meaning_found"] for r in results), sum(r["meaning_total"] for r in results)),
        "corrected_text_exact": _share(sum(r["corrected_exact"] for r in results), n),
        "false_rules": {"false": false_rules, "total": rules_total, "rate": _share(false_rules, rules_total)},
        "problems": dict(Counter(code for r in results for code in r["problems"]).most_common()),
        "repaired": _share(sum(bool(r.get("repairs")) for r in results), n),
        "repairs": dict(Counter(code for r in results for code in r.get("repairs", [])).most_common()),
    }


# ---------------------------------------------------------------- baselines

def no_change_feedback(task: dict, answer: str) -> dict:
    """The floor: 'all points covered, no mistakes'. Valid feedback that finds nothing."""
    points = ["covered"] * len(task["points"])
    score = task_score(points)
    if 2 * word_count(answer) < task["words"]["min"]:
        score = min(score, 1)
    reason = {"en": "Baseline: no judgement.", "bn": "বেসলাইন: কোনো মূল্যায়ন নেই।"}
    return {
        "version": 1,
        "points": points,
        "scores": {"task": {"score": score, "reason": reason},
                   **{name: {"score": 3, "reason": reason} for name in ("coherence", "vocabulary", "accuracy")}},
        "corrections": [],
        "correctedText": answer,
        "praise": reason,
        "summary": reason,
        "practice": [],
    }


# ---------------------------------------------------------------- files

def example_id(path: Path) -> str:
    return Path(path).relative_to(HERE).with_suffix("").as_posix()


def references(split: str) -> dict[str, dict]:
    """id -> example for one split, exactly as build_dataset.py splits them."""
    by_id = {example_id(p): json.loads(p.read_text(encoding="utf-8")) for p in example_paths()}
    ids = {id(example): key for key, example in by_id.items()}
    return {ids[id(example)]: example for example in assign_splits(list(by_id.values()))[split]}


def read_predictions(path: Path, ids: set[str]) -> dict[str, str]:
    """id -> raw output. Unknown or repeated ids are errors; missing ones become empty outputs."""
    outputs: dict[str, str] = {}
    for number, line in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        item = json.loads(line)
        key = item["id"]
        if key not in ids:
            raise ValueError(f"line {number}: '{key}' is not an example in this split")
        if key in outputs:
            raise ValueError(f"line {number}: '{key}' appears twice")
        outputs[key] = item.get("output") or ""
    return {key: outputs.get(key, "") for key in sorted(ids)}


# ---------------------------------------------------------------- command line

def _pct(value: float | None) -> str:
    return "n/a" if value is None else f"{100 * value:5.1f}%"


def format_report(report: dict, title: str) -> str:
    c = report["corrections"]
    lines = [
        f"{title}: {report['n']} examples",
        f"  parsed {_pct(report['parsed'])}   valid {_pct(report['valid'])}",
        "  score        exact    ±1     MAE",
    ]
    for name, s in report["scores"].items():
        mae = "n/a" if s["mae"] is None else f"{s['mae']:.2f}"
        lines.append(f"  {name:<11} {_pct(s['exact'])}  {_pct(s['within_one'])}  {mae:>5}")
    lines += [
        f"  points             {_pct(report['points'])}",
        f"  corrections        P {_pct(c['precision'])}  R {_pct(c['recall'])}  F1 {_pct(c['f1'])}"
        f"  (tp {c['tp']}, fp {c['fp']}, fn {c['fn']})",
        f"  meaning errors     {_pct(report['meaning_recall'])} caught",
        f"  corrected text     {_pct(report['corrected_text_exact'])} exact",
        f"  false rules        {_pct(report['false_rules']['rate'])} of corrections"
        f" ({report['false_rules']['false']} of {report['false_rules']['total']})",
    ]
    if report["repairs"]:
        lines.append(f"  repaired           {_pct(report['repaired'])} of outputs: "
                     + ", ".join(f"{k} {v}" for k, v in report["repairs"].items()))
    if report["problems"]:
        lines.append("  problems: " + ", ".join(f"{k} {v}" for k, v in report["problems"].items()))
    return "\n".join(lines)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--split", choices=("train", "valid", "test"), default="valid")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--predictions", type=Path, help="JSONL of {id, output}")
    source.add_argument("--baseline", choices=BASELINES)
    parser.add_argument("--report", type=Path, help="also write the report (with per-example results) as JSON")
    parser.add_argument("--repair", action="store_true", help="score each output after repair.py has fixed it")
    parser.add_argument("--ids-from", type=Path, help="score only the examples listed in this predictions file (a sample)")
    args = parser.parse_args(argv)

    refs = all_refs = references(args.split)
    if args.ids_from:
        wanted = set(read_predictions(args.ids_from, set(refs)))  # Raises on ids not in the split.
        sample = {json.loads(line)["id"] for line in args.ids_from.read_text(encoding="utf-8").splitlines() if line.strip()}
        refs = {key: refs[key] for key in sorted(wanted & sample)}
    if not refs:
        print(f"The {args.split} split is empty.")
        return 1
    if args.baseline:
        outputs = {key: json.dumps(no_change_feedback(ex["task"], ex["answer"]), ensure_ascii=False)
                   for key, ex in refs.items()}
        title = f"{args.baseline} baseline on {args.split}"
    else:
        outputs = read_predictions(args.predictions, set(all_refs))
        title = f"{args.predictions.name} on {args.split}"
    if args.repair:
        title += ", repaired"

    slugs = load_grammar_slugs()
    results = {key: score_one(refs[key], outputs[key], slugs, repair=args.repair) for key in sorted(refs)}
    report = aggregate(list(results.values()))
    print(format_report(report, title))
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        full = {"title": title, **report, "examples": results}
        args.report.write_text(json.dumps(full, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
