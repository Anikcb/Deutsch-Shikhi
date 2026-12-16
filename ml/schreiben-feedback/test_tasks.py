"""Tests for writing tasks (tasks/*.json) and their link to examples. Run: python3 -m unittest -v

A task must fit the scope table in RUBRIC.md (length and number of points per level and kind),
and every example must carry exactly the task in tasks/, so feedback is never written against a
task that has since changed.
"""

import copy
import json
import unittest
from pathlib import Path

from check_feedback import check_task, example_paths, load_tasks, task_mismatch

HERE = Path(__file__).parent

TASK = {
    "id": "a2-email-900",
    "level": "A2",
    "kind": "email",
    "register": "formal",
    "situation": {
        "de": "Sie möchten eine Wohnung mieten. Schreiben Sie an den Vermieter.",
        "en": "You want to rent a flat. Write to the landlord.",
        "bn": "আপনি একটি ফ্ল্যাট ভাড়া নিতে চান। বাড়িওয়ালাকে লিখুন।",
    },
    "points": [
        {"de": "Fragen Sie nach der Miete.", "en": "Ask about the rent.", "bn": "ভাড়া কত জিজ্ঞেস করুন।"},
        {"de": "Fragen Sie nach einem Termin.", "en": "Ask for a viewing.", "bn": "দেখার সময় চেয়ে নিন।"},
        {"de": "Stellen Sie sich kurz vor.", "en": "Introduce yourself.", "bn": "নিজের পরিচয় দিন।"},
    ],
    "words": {"min": 40, "max": 70},
}


def codes(task):
    return sorted({p.code for p in check_task(task)})


def edited(**changes):
    task = copy.deepcopy(TASK)
    task.update(changes)
    return task


class Scope(unittest.TestCase):
    def test_a_task_in_scope_has_no_problems(self):
        self.assertEqual(codes(TASK), [])

    def test_the_shape_is_checked_by_the_schema(self):
        task = edited()
        del task["register"]
        self.assertEqual(codes(task), ["schema"])

    def test_the_id_must_match_level_and_kind(self):
        self.assertEqual(codes(edited(id="a1-email-900")), ["task-id"])
        self.assertEqual(codes(edited(id="a2-message-900")), ["task-id"])

    def test_an_a1_email_is_out_of_scope(self):
        self.assertEqual(codes(edited(id="a1-email-900", level="A1")), ["task-scope"])

    def test_the_length_must_match_the_scope_table(self):
        self.assertEqual(codes(edited(words={"min": 20, "max": 40})), ["task-words"])

    def test_the_number_of_points_must_match_the_scope_table(self):
        two = TASK["points"][:2]
        self.assertEqual(codes(edited(points=two)), ["task-points"])
        a2_message = edited(id="a2-message-900", kind="message", words={"min": 20, "max": 40})
        self.assertEqual(codes(a2_message), [])
        a2_message["points"] = TASK["points"] + [TASK["points"][0]]
        self.assertEqual(codes(a2_message), ["task-points"])

    def test_each_language_is_in_its_own_script(self):
        task = edited()
        task["points"][1]["bn"] = "Ask for a viewing."
        self.assertEqual(codes(task), ["bn-script"])
        task = edited()
        task["situation"]["de"] = "আপনি একটি ফ্ল্যাট ভাড়া নিতে চান।"
        self.assertEqual(codes(task), ["de-script"])


class TaskFiles(unittest.TestCase):
    def setUp(self):
        self.tasks = load_tasks()

    def test_there_are_about_forty_tasks(self):
        self.assertGreaterEqual(len(self.tasks), 40)

    def test_every_task_file_passes(self):
        for task_id, task in self.tasks.items():
            with self.subTest(task=task_id):
                self.assertEqual([str(p) for p in check_task(task)], [])

    def test_task_ids_match_file_names(self):
        for path in sorted((HERE / "tasks").glob("*.json")):
            with self.subTest(path=path.name):
                self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["id"], path.stem)

    def test_every_level_kind_and_register_is_represented(self):
        seen = {(t["level"], t["kind"], t["register"]) for t in self.tasks.values()}
        for combo in [
            ("A1", "message", "informal"), ("A1", "message", "formal"),
            ("A2", "message", "informal"), ("A2", "message", "formal"),
            ("A2", "email", "informal"), ("A2", "email", "formal"),
        ]:
            with self.subTest(combo=combo):
                self.assertIn(combo, seen)

    def test_no_two_tasks_share_a_situation(self):
        situations = [t["situation"]["de"] for t in self.tasks.values()]
        self.assertEqual(len(situations), len(set(situations)))


class ExamplesUseTaskFiles(unittest.TestCase):
    def test_an_unchanged_task_matches(self):
        self.assertIsNone(task_mismatch(TASK, {"a2-email-900": TASK}))

    def test_an_unknown_task_is_reported(self):
        self.assertEqual(task_mismatch(TASK, {}).code, "task-unknown")

    def test_a_changed_task_is_reported(self):
        changed = edited(words={"min": 40, "max": 80})
        self.assertEqual(task_mismatch(changed, {"a2-email-900": TASK}).code, "task-changed")

    def test_every_example_uses_its_task_file_unchanged(self):
        tasks = load_tasks()
        for path in example_paths():
            with self.subTest(path=str(path.relative_to(HERE))):
                example = json.loads(path.read_text(encoding="utf-8"))
                self.assertIsNone(task_mismatch(example["task"], tasks))


if __name__ == "__main__":
    unittest.main()
