"""Tests for the training-data builder. Run: python3 -m unittest -v

The builder turns checked examples into chat-format JSONL for fine-tuning. What matters most:
nothing that fails the checker gets in, the prompt is the same one evaluation and the app will
use, and no task appears in more than one split (or the test score would be flattered).
"""

import copy
import json
import tempfile
import unittest
from pathlib import Path

from build_dataset import (
    HAND_WEIGHT,
    SYSTEM_PROMPT,
    BuildError,
    assign_splits,
    build,
    to_chat,
    user_message,
)
from build_dataset import _goes_to_valid

HERE = Path(__file__).parent
EXAMPLE = json.loads((HERE / "examples" / "a1-message-001.json").read_text(encoding="utf-8"))


def example(task_id, german="draft"):
    ex = copy.deepcopy(EXAMPLE)
    ex["task"]["id"] = task_id
    ex["review"]["german"] = german
    return ex


class Prompt(unittest.TestCase):
    def test_the_user_message_carries_the_task_and_the_answer(self):
        message = json.loads(user_message(EXAMPLE["task"], EXAMPLE["answer"]))
        self.assertEqual(message["answer"], EXAMPLE["answer"])
        self.assertEqual(message["task"]["points"], EXAMPLE["task"]["points"])
        self.assertEqual(message["task"]["level"], "A1")

    def test_the_user_message_leaves_out_the_task_id(self):
        message = json.loads(user_message(EXAMPLE["task"], EXAMPLE["answer"]))
        self.assertNotIn("id", message["task"])

    def test_the_user_message_is_the_same_every_time(self):
        a = user_message(EXAMPLE["task"], EXAMPLE["answer"])
        b = user_message(copy.deepcopy(EXAMPLE["task"]), EXAMPLE["answer"])
        self.assertEqual(a, b)

    def test_a_chat_is_system_user_assistant(self):
        chat = to_chat(EXAMPLE)
        self.assertEqual([m["role"] for m in chat["messages"]], ["system", "user", "assistant"])
        self.assertEqual(chat["messages"][0]["content"], SYSTEM_PROMPT)

    def test_the_assistant_message_is_exactly_the_feedback(self):
        chat = to_chat(EXAMPLE)
        self.assertEqual(json.loads(chat["messages"][2]["content"]), EXAMPLE["feedback"])

    def test_review_notes_never_reach_the_model(self):
        chat = json.dumps(to_chat(EXAMPLE), ensure_ascii=False)
        self.assertNotIn(EXAMPLE["review"]["notes"], chat)


class Splits(unittest.TestCase):
    def test_teacher_checked_examples_go_to_the_test_set(self):
        splits = assign_splits([example("a1-message-101", "teacher-checked")])
        self.assertEqual(len(splits["test"]), 1)

    def test_drafts_of_a_test_task_are_left_out_not_trained_on(self):
        splits = assign_splits([example("a1-message-101", "teacher-checked"), example("a1-message-101")])
        self.assertEqual(len(splits["test"]), 1)
        self.assertEqual(len(splits["train"]) + len(splits["valid"]), 0)
        self.assertEqual(len(splits["left_out"]), 1)

    def test_no_task_is_in_two_splits(self):
        examples = [example(f"a1-message-{n:03d}") for n in range(100, 160) for _ in range(3)]
        examples += [example("a1-message-100", "teacher-checked")]
        splits = assign_splits(examples)
        seen = {}
        for name in ("train", "valid", "test"):
            for ex in splits[name]:
                seen.setdefault(ex["task"]["id"], set()).add(name)
        self.assertTrue(all(len(names) == 1 for names in seen.values()))

    def test_some_tasks_are_kept_for_validation(self):
        examples = [example(f"a1-message-{n:03d}") for n in range(100, 160)]
        splits = assign_splits(examples)
        self.assertGreater(len(splits["valid"]), 0)
        self.assertGreater(len(splits["train"]), len(splits["valid"]))

    def test_the_split_does_not_change_between_runs(self):
        examples = [example(f"a1-message-{n:03d}") for n in range(100, 160)]
        first = [ex["task"]["id"] for ex in assign_splits(examples)["valid"]]
        second = [ex["task"]["id"] for ex in assign_splits(list(reversed(examples)))["valid"]]
        self.assertEqual(sorted(first), sorted(second))


def jsonl(path):
    return [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines()]


class Build(unittest.TestCase):
    def test_build_writes_hand_written_training_examples_hand_weight_times(self):
        with tempfile.TemporaryDirectory() as out:
            paths = sorted((HERE / "examples").glob("*.json"))
            report = build(paths, Path(out))
            train, valid, test = (jsonl(Path(out) / f"{n}.jsonl") for n in ("train", "valid", "test"))
            self.assertEqual(sum(report[name] for name in ("train", "valid", "test")), len(paths))
            self.assertEqual(len(train), HAND_WEIGHT * report["train"])
            self.assertEqual(report["train_lines"], len(train))
            self.assertEqual(len(valid), report["valid"])  # Validation and test are never repeated.
            self.assertEqual(len(test), report["test"])
            self.assertTrue(all(len(line["messages"]) == 3 for line in train + valid + test))

    def test_generated_examples_are_written_once(self):
        source = next(p for p in sorted((HERE / "examples").glob("*.json"))
                      if not _goes_to_valid(json.loads(p.read_text(encoding="utf-8"))["task"]["id"]))
        with tempfile.TemporaryDirectory() as tmp:
            hand, generated = Path(tmp) / "01.json", Path(tmp) / "01a.json"
            hand.write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
            generated.write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
            report = build([hand, generated], Path(tmp) / "out")
            self.assertEqual(report["train"], 2)
            self.assertEqual(report["train_lines"], HAND_WEIGHT + 1)
            self.assertEqual(len(jsonl(Path(tmp) / "out" / "train.jsonl")), HAND_WEIGHT + 1)

    def test_hand_weight_is_more_than_one(self):
        self.assertGreater(HAND_WEIGHT, 1)

    def test_build_refuses_an_example_that_fails_the_checker(self):
        bad = copy.deepcopy(EXAMPLE)
        bad["feedback"]["corrections"][0]["original"] = "words that are not in the answer"
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bad.json"
            path.write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
            with self.assertRaises(BuildError) as raised:
                build([path], Path(tmp) / "out")
            self.assertIn("original-not-in-answer", str(raised.exception))
            self.assertFalse((Path(tmp) / "out").exists())


if __name__ == "__main__":
    unittest.main()
