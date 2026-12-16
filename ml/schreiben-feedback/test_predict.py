"""Tests for the prediction runner. Run: python3 -m unittest -v

predict.py asks a model for feedback on every example of a split and writes the raw outputs in
the format evaluate.py reads. These tests use a fake model, so they need no API key and no
network; the real Claude call is a thin function at the edge.
"""

import json
import tempfile
import unittest
from pathlib import Path

from build_dataset import SYSTEM_PROMPT, user_message
from evaluate import aggregate, read_predictions, references, score_one
from check_feedback import load_grammar_slugs
from predict import guided_system_prompt, run, run_many, shot_example

REFS = references("valid")


def perfect_model(refs):
    """A fake model that answers with the reference feedback for whichever answer it is shown."""
    by_message = {user_message(ex["task"], ex["answer"]): ex["feedback"] for ex in refs.values()}

    def generate(system, user):
        return json.dumps(by_message[user], ensure_ascii=False), None

    return generate


class Prompts(unittest.TestCase):
    def test_the_guided_prompt_starts_with_the_training_prompt(self):
        self.assertTrue(guided_system_prompt().startswith(SYSTEM_PROMPT))

    def test_the_guided_prompt_carries_the_rubric_schema_lessons_and_one_example(self):
        prompt = guided_system_prompt()
        rubric = (Path(__file__).parent / "RUBRIC.md").read_text(encoding="utf-8")
        self.assertIn(rubric.strip(), prompt)
        self.assertIn('"correctedText"', prompt)
        self.assertIn("weil-and-dass (A2)", prompt)
        shot = shot_example()
        self.assertIn(user_message(shot["task"], shot["answer"]), prompt)

    def test_the_example_in_the_prompt_is_never_one_being_evaluated(self):
        shot = shot_example()
        for split in ("valid", "test"):
            for ex in references(split).values():
                self.assertNotEqual(ex["task"]["id"], shot["task"]["id"])

    def test_the_guided_prompt_is_the_same_every_time(self):
        self.assertEqual(guided_system_prompt(), guided_system_prompt())


class Run(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.out = Path(self.tmp.name) / "preds.jsonl"

    def lines(self):
        return [json.loads(l) for l in self.out.read_text(encoding="utf-8").splitlines()]

    def test_one_line_per_example_with_the_raw_output(self):
        counts = run(REFS, perfect_model(REFS), SYSTEM_PROMPT, self.out)
        self.assertEqual(counts, {"done": len(REFS), "skipped": 0, "failed": 0})
        self.assertEqual(sorted(l["id"] for l in self.lines()), sorted(REFS))

    def test_the_model_sees_the_system_prompt_and_the_training_user_message(self):
        seen = []
        some = dict(list(REFS.items())[:2])
        run(some, lambda s, u: seen.append((s, u)) or ("{}", None), "SYSTEM", self.out)
        expected = [("SYSTEM", user_message(ex["task"], ex["answer"])) for _, ex in sorted(some.items())]
        self.assertEqual(seen, expected)

    def test_a_second_run_skips_what_is_already_done(self):
        some = dict(list(REFS.items())[:3])
        run(dict(list(some.items())[:1]), perfect_model(REFS), SYSTEM_PROMPT, self.out)
        counts = run(some, perfect_model(REFS), SYSTEM_PROMPT, self.out)
        self.assertEqual(counts, {"done": 2, "skipped": 1, "failed": 0})
        self.assertEqual(len(self.lines()), 3)

    def test_a_refusal_or_empty_reply_is_recorded_and_retried_next_time(self):
        some = dict(list(REFS.items())[:2])
        counts = run(some, lambda s, u: ("", "refusal"), SYSTEM_PROMPT, self.out)
        self.assertEqual(counts["failed"], 2)
        self.assertEqual({l["error"] for l in self.lines()}, {"refusal"})
        counts = run(some, perfect_model(REFS), SYSTEM_PROMPT, self.out)
        self.assertEqual(counts, {"done": 2, "skipped": 0, "failed": 0})
        latest = read_predictions(self.out, set(some))
        self.assertTrue(all(latest[key] for key in some))

    def test_an_exception_stops_the_run_but_keeps_what_was_written(self):
        calls = []

        def flaky(system, user):
            calls.append(user)
            if len(calls) == 2:
                raise RuntimeError("401 invalid key")
            return "{}", None

        some = dict(list(REFS.items())[:3])
        with self.assertRaises(RuntimeError):
            run(some, flaky, SYSTEM_PROMPT, self.out)
        self.assertEqual(len(self.lines()), 1)

    def test_the_output_file_scores_perfectly_for_a_perfect_model(self):
        run(REFS, perfect_model(REFS), SYSTEM_PROMPT, self.out)
        outputs = read_predictions(self.out, set(REFS))
        slugs = load_grammar_slugs()
        report = aggregate([score_one(REFS[k], outputs[k], slugs) for k in REFS])
        self.assertEqual(report["valid"], 1.0)
        self.assertEqual(report["corrections"]["f1"], 1.0)



class RunMany(unittest.TestCase):
    """A GPU model is much faster when it answers several examples at once."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.out = Path(self.tmp.name) / "preds.jsonl"

    def test_examples_go_in_batches_in_id_order(self):
        batches = []
        some = dict(list(REFS.items())[:7])

        def generate_many(system, users):
            batches.append(users)
            return [("{}", None) for _ in users]

        counts = run_many(some, generate_many, SYSTEM_PROMPT, self.out, batch_size=3)
        self.assertEqual([len(b) for b in batches], [3, 3, 1])
        expected = [user_message(ex["task"], ex["answer"]) for _, ex in sorted(some.items())]
        self.assertEqual([u for b in batches for u in b], expected)
        self.assertEqual(counts, {"done": 7, "skipped": 0, "failed": 0})

    def test_a_reply_per_example_is_required(self):
        some = dict(list(REFS.items())[:2])
        with self.assertRaises(ValueError):
            run_many(some, lambda s, us: [("{}", None)], SYSTEM_PROMPT, self.out, batch_size=2)

    def test_a_failing_batch_keeps_the_earlier_batches(self):
        calls = []

        def generate_many(system, users):
            calls.append(users)
            if len(calls) == 2:
                raise RuntimeError("CUDA out of memory")
            return [("{}", None) for _ in users]

        with self.assertRaises(RuntimeError):
            run_many(dict(list(REFS.items())[:4]), generate_many, SYSTEM_PROMPT, self.out, batch_size=2)
        self.assertEqual(len(self.out.read_text(encoding="utf-8").splitlines()), 2)

    def test_progress_is_reported_after_every_batch(self):
        seen = []
        run_many(dict(list(REFS.items())[:5]), lambda s, us: [("{}", None) for _ in us], SYSTEM_PROMPT,
                 self.out, batch_size=2, progress=lambda done, total: seen.append((done, total)))
        self.assertEqual(seen, [(2, 5), (4, 5), (5, 5)])

    def test_progress_counts_only_the_examples_still_to_do(self):
        some = dict(list(REFS.items())[:3])
        run_many(dict(list(some.items())[:1]), lambda s, us: [("{}", None) for _ in us], SYSTEM_PROMPT, self.out)
        seen = []
        run_many(some, lambda s, us: [("{}", None) for _ in us], SYSTEM_PROMPT, self.out,
                 batch_size=1, progress=lambda done, total: seen.append((done, total)))
        self.assertEqual(seen, [(1, 2), (2, 2)])

    def test_the_limit_counts_examples_not_batches(self):
        counts = run_many(REFS, lambda s, us: [("{}", None) for _ in us], SYSTEM_PROMPT, self.out, limit=5, batch_size=4)
        self.assertEqual(counts["done"], 5)


if __name__ == "__main__":
    unittest.main()
