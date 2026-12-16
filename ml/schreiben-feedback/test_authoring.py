"""Tests for the authoring helper that turns a compact draft into a full example. Run: python3 -m unittest -v

The helper computes what a person should never type by hand: the corrected text (every
correction applied, nothing else changed) and the task score (from the points and the length).
"""

import unittest

from authoring import apply_corrections, make_example, write_example
from check_feedback import check, load_grammar_slugs, load_tasks

TASK = load_tasks()["a1-message-001"]
ANSWER = "Hallo Jonas, danke für die Einladung. Am Samstag ich habe keine Zeit, weil ich muss arbeiten. Hast du am Sonntag Zeit? Viele Grüße Rafi"
SC = {
    "task": ("All three points.", "তিনটি বিষয়ই আছে।"),
    "coherence": (3, "Clear and joined with weil.", "পরিষ্কার, weil দিয়ে যুক্ত।"),
    "vocabulary": (3, "Fits the situation.", "পরিস্থিতির সঙ্গে মানানসই।"),
    "accuracy": (2, "Two word-order mistakes.", "শব্দক্রমে দুটি ভুল।"),
}
CORRECTIONS = [
    ("Am Samstag ich habe", "Am Samstag habe ich", "verb-position", "error",
     "The verb comes second.", "ক্রিয়া দ্বিতীয় স্থানে বসে।"),
    ("weil ich muss arbeiten", "weil ich arbeiten muss", "verb-position", "error",
     "After weil the verb goes to the end.", "weil-এর পরে ক্রিয়া শেষে যায়।"),
]


def draft(**changes):
    args = dict(
        task=TASK, answer=ANSWER, points=["covered", "covered", "covered"], scores=SC,
        corrections=CORRECTIONS, praise=("Good closing.", "শেষটা ভালো।"),
        summary=("Watch the verb position.", "ক্রিয়ার জায়গা খেয়াল রাখুন।"),
        practice=["word-order-and-questions"],
    )
    args.update(changes)
    return make_example(**args)


class ApplyCorrections(unittest.TestCase):
    def test_every_correction_is_applied_in_order(self):
        self.assertEqual(
            apply_corrections("a b a c", [{"original": "a", "corrected": "x"}, {"original": "a", "corrected": "y"}]),
            "x b y c",
        )

    def test_a_later_correction_starts_after_the_earlier_one(self):
        fixed = apply_corrections("ich gehe, ich gehe", [{"original": "gehe", "corrected": "komme"}] * 2)
        self.assertEqual(fixed, "ich komme, ich komme")

    def test_a_quote_not_in_the_answer_is_an_error(self):
        with self.assertRaises(ValueError):
            apply_corrections("ich gehe", [{"original": "du gehst", "corrected": "du gehst"}])

    def test_no_corrections_leaves_the_text_alone(self):
        self.assertEqual(apply_corrections("Alles gut.\nTschüss", []), "Alles gut.\nTschüss")


class MakeExample(unittest.TestCase):
    def test_the_example_passes_the_checker(self):
        ex = draft()
        problems = check(ex["task"], ex["answer"], ex["feedback"], load_grammar_slugs())
        self.assertEqual([str(p) for p in problems], [])

    def test_the_corrected_text_is_computed(self):
        self.assertIn("weil ich arbeiten muss", draft()["feedback"]["correctedText"])

    def test_the_task_score_follows_the_points(self):
        self.assertEqual(draft(points=["covered", "covered", "missing"])["feedback"]["scores"]["task"]["score"], 2)

    def test_a_much_too_short_answer_scores_at_most_one(self):
        ex = draft(answer="Hallo Jonas, danke. Ich komme nicht. Tschüss", corrections=[], scores={**SC, "accuracy": (3, "No errors.", "কোনো ভুল নেই।")}, practice=[])
        self.assertEqual(ex["feedback"]["scores"]["task"]["score"], 1)

    def test_new_examples_are_drafts(self):
        self.assertEqual(draft()["review"]["german"], "draft")
        self.assertEqual(draft()["review"]["bengali"], "draft")

    def test_write_refuses_an_example_that_fails_the_checker(self):
        import tempfile
        from pathlib import Path
        bad = draft(scores={**SC, "accuracy": (3, "Perfect.", "নিখুঁত।")})  # has errors, so 3 is wrong
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError) as raised:
                write_example(bad, Path(tmp) / "01.json")
            self.assertIn("accuracy-score", str(raised.exception))
            self.assertFalse((Path(tmp) / "01.json").exists())


if __name__ == "__main__":
    unittest.main()
