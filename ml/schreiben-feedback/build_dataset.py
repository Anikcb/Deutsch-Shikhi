"""Builds chat-format JSONL for fine-tuning from checked examples.

    python build_dataset.py [example.json …]      (default: examples/*.json and data/**/*.json)

Writes build/train.jsonl, build/valid.jsonl and build/test.jsonl. Each line is
{"messages": [system, user, assistant]}: the user message is the task and the answer, the
assistant message is the feedback JSON. Evaluation and the app send the same system and user
messages, so import SYSTEM_PROMPT and user_message from here rather than copying them.

Splits are made by task, never by example, so the model is never tested on a task it trained on:
  * test:  teacher-checked examples (RUBRIC.md, "Review"). Drafts of those tasks are left out.
  * valid: about one task in ten, chosen by a hash of its id, so it is the same every run.
  * train: everything else.
Any example that fails check_feedback.py stops the build; nothing is written.

In train.jsonl each hand-written example is written HAND_WEIGHT times and each generated one
(augment.py, data/<task>/NN<letter>.json) once, so the hand-written feedback, with its varied
wording and its meaning errors, keeps a fair share of the training. Validation and test are
written once.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

from check_feedback import check_file, example_paths, load_grammar_slugs, load_tasks

HERE = Path(__file__).parent
OUT_DIR = HERE / "build"
VALID_SHARE = 10  # One task in VALID_SHARE goes to validation.
HAND_WEIGHT = 2   # Times each hand-written training example is written to train.jsonl.
GENERATED = re.compile(r"\d\d[a-z]\.json")  # Files made by augment.py.

SYSTEM_PROMPT = (
    "You give feedback on short German texts written by A1/A2 learners whose first language is "
    "Bengali. You receive the writing task and the learner's answer as JSON. Reply with one JSON "
    "object, the feedback, following the Deutsch-Shikhi rubric: a status for each task point; "
    "task, coherence, vocabulary and accuracy scores from 0 to 3 with reasons; corrections that "
    "quote the answer exactly, in order, never changing what is already correct; the corrected "
    "text; one concrete praise; a short summary naming the first thing to work on; and up to two "
    "grammar lessons to practise. Write every explanation in English and in Bengali, addressing "
    "the learner as আপনি. Output only the JSON."
)


class BuildError(Exception):
    pass


def user_message(task: dict, answer: str) -> str:
    """The task (without its id, which means nothing to the model) and the answer, as JSON."""
    shown = {key: value for key, value in task.items() if key != "id"}
    return json.dumps({"task": shown, "answer": answer}, ensure_ascii=False)


def to_chat(example: dict) -> dict:
    return {
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_message(example["task"], example["answer"])},
            {"role": "assistant", "content": json.dumps(example["feedback"], ensure_ascii=False)},
        ]
    }


def _goes_to_valid(task_id: str) -> bool:
    digest = hashlib.sha256(task_id.encode("utf-8")).digest()
    return digest[0] % VALID_SHARE == 0


def assign_splits(examples: list[dict]) -> dict[str, list[dict]]:
    test_tasks = {ex["task"]["id"] for ex in examples if ex["review"]["german"] == "teacher-checked"}
    splits: dict[str, list[dict]] = {"train": [], "valid": [], "test": [], "left_out": []}
    for ex in examples:
        task_id = ex["task"]["id"]
        if task_id in test_tasks:
            name = "test" if ex["review"]["german"] == "teacher-checked" else "left_out"
        else:
            name = "valid" if _goes_to_valid(task_id) else "train"
        splits[name].append(ex)
    return splits


def build(paths: list[Path], out_dir: Path = OUT_DIR) -> dict[str, int]:
    """Check every example, split them and write the JSONL files. Returns examples per split,
    and train_lines: the lines in train.jsonl once hand-written examples are weighted."""
    slugs, tasks = load_grammar_slugs(), load_tasks()
    failures = []
    for path in paths:
        problems = check_file(path, slugs, tasks if tasks else None)
        if problems:
            failures.append(f"{path}:\n" + "\n".join(f"    {p}" for p in problems))
    if failures:
        raise BuildError(f"{len(failures)} example(s) fail the checker; nothing written.\n" + "\n".join(failures))

    examples = [json.loads(Path(p).read_text(encoding="utf-8")) for p in paths]
    generated = {id(ex) for ex, p in zip(examples, paths) if GENERATED.fullmatch(Path(p).name)}
    splits = assign_splits(examples)
    out_dir.mkdir(parents=True, exist_ok=True)
    report = {name: len(items) for name, items in splits.items()}
    for name in ("train", "valid", "test"):
        lines = []
        for ex in splits[name]:
            times = 1 if name != "train" or id(ex) in generated else HAND_WEIGHT
            lines += [json.dumps(to_chat(ex), ensure_ascii=False)] * times
        (out_dir / f"{name}.jsonl").write_text("".join(line + "\n" for line in lines), encoding="utf-8")
        if name == "train":
            report["train_lines"] = len(lines)
    return report


def main(argv: list[str]) -> int:
    paths = [Path(a) for a in argv] or example_paths()
    try:
        report = build(paths)
    except BuildError as error:
        print(error)
        return 1
    print(", ".join(f"{name}: {count}" for name, count in report.items()), f"→ {OUT_DIR}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
