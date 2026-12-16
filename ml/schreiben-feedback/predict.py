"""Asks a model for feedback on every example of a split and saves the raw outputs for evaluate.py.

    pip install -r requirements-predict.txt                    # once (the Anthropic SDK)
    python predict.py --split valid --limit 3                  # a cheap trial first
    python predict.py --split valid                            # then the rest (resumes)
    python evaluate.py --split valid --predictions build/preds-claude-opus-5-5-guided.jsonl

Writes JSONL, one line per example: {"id", "output", "error"}. A second run skips examples that
already have an output and retries the failed ones, so an interrupted run can simply be restarted.

Two prompts:
  * training: exactly what the fine-tuned model will get (build_dataset.SYSTEM_PROMPT).
  * guided (default): the same, plus the rubric, the output schema, the grammar lessons and one
    worked example from the training split. A model that was never trained on our format needs
    this to have a fair chance, so it is the right prompt for baselines.

The untrained small model runs in the Colab notebook (Phase 4) with run() and the same prompts,
so its outputs land in the same format.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Callable

from build_dataset import SYSTEM_PROMPT, user_message
from check_feedback import SCHEMA, load_grammar_slugs
from evaluate import references

HERE = Path(__file__).parent
BUILD = HERE / "build"
DEFAULT_MODEL = "claude-opus-5-5"

# generate(system, user) -> (output text, error or None). Raising stops the run.
Generate = Callable[[str, str], "tuple[str, str | None]"]
# generate_many(system, users) -> one (output, error) per user message, in order.
GenerateMany = Callable[[str, "list[str]"], "list[tuple[str, str | None]]"]


# ---------------------------------------------------------------- prompts

def shot_example() -> dict:
    """The worked example shown in the guided prompt: the first one in the training split."""
    train = references("train")
    return train[sorted(train)[0]]


def guided_system_prompt() -> str:
    shot = shot_example()
    lessons = ", ".join(f"{slug} ({level})" for slug, level in sorted(load_grammar_slugs().items()))
    schema = json.dumps(SCHEMA["$defs"], ensure_ascii=False, indent=1)
    return "\n\n".join([
        SYSTEM_PROMPT,
        "The rubric you follow:\n\n" + (HERE / "RUBRIC.md").read_text(encoding="utf-8").strip(),
        "Your reply is one `feedback` object as defined in this JSON schema ($defs):\n\n" + schema,
        "Grammar lessons you may name in `practice` (slug and level; never above the task's level): " + lessons,
        "An example. The user sends:\n\n" + user_message(shot["task"], shot["answer"])
        + "\n\nYou reply:\n\n" + json.dumps(shot["feedback"], ensure_ascii=False),
    ])


# ---------------------------------------------------------------- running

def _read(out: Path) -> list[dict]:
    if not out.exists():
        return []
    return [json.loads(line) for line in out.read_text(encoding="utf-8").splitlines() if line.strip()]


def run(refs: dict[str, dict], generate: Generate, system: str, out: Path, limit: int | None = None) -> dict[str, int]:
    """Fill `out` with one output per example, one example at a time (for an API)."""
    return run_many(refs, lambda s, users: [generate(s, u) for u in users], system, out, limit, batch_size=1)


def run_many(
    refs: dict[str, dict],
    generate_many: GenerateMany,
    system: str,
    out: Path,
    limit: int | None = None,
    batch_size: int = 8,
    progress: Callable[[int, int], None] | None = None,
) -> dict[str, int]:
    """Fill `out` with one output per example, keeping earlier successes and retrying failures.

    Examples go to the model in batches, in id order. Each batch is written as soon as it is
    answered, so if the model fails (raises), everything before that batch is kept.
    progress(done, total), if given, is called after each batch with the examples answered so far
    in this run and the number this run set out to answer.
    """
    kept = [line for line in _read(out) if line.get("output") and line["id"] in refs]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(json.dumps(line, ensure_ascii=False) + "\n" for line in kept), encoding="utf-8")
    done_ids = {line["id"] for line in kept}

    counts = {"done": 0, "skipped": len(done_ids), "failed": 0}
    todo = [key for key in sorted(refs) if key not in done_ids][:limit]
    with out.open("a", encoding="utf-8") as f:
        for start in range(0, len(todo), batch_size):
            keys = todo[start : start + batch_size]
            users = [user_message(refs[k]["task"], refs[k]["answer"]) for k in keys]
            replies = generate_many(system, users)
            if len(replies) != len(keys):
                raise ValueError(f"{len(replies)} replies for {len(keys)} examples")
            for key, (output, error) in zip(keys, replies):
                if not output and not error:
                    error = "empty reply"
                f.write(json.dumps({"id": key, "output": output, "error": error}, ensure_ascii=False) + "\n")
                counts["failed" if error else "done"] += 1
            f.flush()
            if progress:
                progress(start + len(keys), len(todo))
    return counts


def claude(model: str, effort: str) -> Generate:
    """Calls Claude through the Anthropic SDK. Credentials come from the environment."""
    import anthropic  # Only needed here, so the tests and the evaluator run without it.

    client = anthropic.Anthropic()

    def generate(system: str, user: str) -> tuple[str, str | None]:
        response = client.beta.messages.create(
            model=model,
            max_tokens=16000,
            # The system prompt is the same for every example: cache it.
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": user}],
            output_config={"effort": effort},
            # If a safety classifier declines, the API retries on a fallback model in the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        text = "".join(block.text for block in response.content if block.type == "text")
        if response.stop_reason == "refusal":
            return text, "refusal"
        if response.stop_reason == "max_tokens":
            return text, "max_tokens"
        return text, None

    return generate


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--split", choices=("train", "valid", "test"), default="valid")
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--effort", choices=("low", "medium", "high", "xhigh", "max"), default="medium")
    parser.add_argument("--prompt", choices=("guided", "training"), default="guided")
    parser.add_argument("--limit", type=int, help="ask about at most this many new examples")
    parser.add_argument("--out", type=Path, help="default: build/preds-<model>-<prompt>.jsonl")
    args = parser.parse_args(argv)

    refs = references(args.split)
    system = guided_system_prompt() if args.prompt == "guided" else SYSTEM_PROMPT
    out = args.out or BUILD / f"preds-{args.model}-{args.prompt}.jsonl"
    counts = run(refs, claude(args.model, args.effort), system, out, args.limit)
    print(f"{counts['done']} new, {counts['skipped']} already done, {counts['failed']} failed → {out}")
    return 1 if counts["failed"] else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
