"""Tests for the Schreiben feedback checker. Run: python3 -m unittest -v

The checker is what keeps training data honest, and later it judges model output the same way,
so every rule in RUBRIC.md that a program can check has a test here.
"""

import copy
import json
import unittest
from pathlib import Path

from check_feedback import check, check_file, example_paths, load_grammar_slugs, load_tasks, task_score, word_count

HERE = Path(__file__).parent
SLUGS = {"word-order-and-questions": "A1", "accusative": "A1", "dative": "A2"}

TASK = {
    "id": "a1-message-test",
    "level": "A1",
    "kind": "message",
    "register": "informal",
    "situation": {
        "de": "Dein Freund Jonas lädt dich zu seinem Geburtstag ein. Du kannst nicht kommen.",
        "en": "Your friend Jonas invites you to his birthday. You cannot come.",
        "bn": "তোমার বন্ধু ইয়োনাস তোমাকে তার জন্মদিনে ডেকেছে। তুমি যেতে পারবে না।",
    },
    "points": [
        {"de": "Bedanke dich.", "en": "Say thank you.", "bn": "ধন্যবাদ দাও।"},
        {"de": "Warum kannst du nicht kommen?", "en": "Why can't you come?", "bn": "কেন যেতে পারবে না?"},
    ],
    "words": {"min": 10, "max": 40},
}

ANSWER = "Hallo Jonas, danke für die Einladung. Ich kann nicht kommen, weil ich muss arbeiten. Viele Grüße Rafi"


def reason(en="Fine.", bn="ঠিক আছে।"):
    return {"en": en, "bn": bn}


FEEDBACK = {
    "version": 1,
    "points": ["covered", "covered"],
    "scores": {
        "task": {"score": 3, "reason": reason()},
        "coherence": {"score": 3, "reason": reason()},
        "vocabulary": {"score": 3, "reason": reason()},
        "accuracy": {"score": 2, "reason": reason()},
    },
    "corrections": [
        {
            "original": "weil ich muss arbeiten",
            "corrected": "weil ich arbeiten muss",
            "type": "verb-position",
            "severity": "error",
            "explain": reason("After weil the verb goes to the end.", "weil-এর পরে ক্রিয়া শেষে যায়।"),
        }
    ],
    "correctedText": "Hallo Jonas, danke für die Einladung. Ich kann nicht kommen, weil ich arbeiten muss. Viele Grüße Rafi",
    "praise": reason("Clear greeting and closing.", "শুরু আর শেষ পরিষ্কার।"),
    "summary": reason("Good message; watch the verb after weil.", "ভালো মেসেজ; weil-এর পরে ক্রিয়ার জায়গা খেয়াল করো।"),
    "practice": ["word-order-and-questions"],
}


def codes(task=TASK, answer=ANSWER, feedback=FEEDBACK):
    return sorted({p.code for p in check(task, answer, feedback, SLUGS)})


def edited(**changes):
    """A copy of FEEDBACK with top-level fields replaced."""
    fb = copy.deepcopy(FEEDBACK)
    fb.update(changes)
    return fb


class ValidFeedback(unittest.TestCase):
    def test_a_correct_feedback_has_no_problems(self):
        self.assertEqual(codes(), [])

    def test_no_corrections_is_fine_when_the_text_is_unchanged(self):
        answer = "Hallo Jonas, danke! Ich kann nicht kommen, ich arbeite. Viele Grüße Rafi"
        fb = edited(corrections=[], correctedText=answer, practice=[])
        fb["scores"]["accuracy"]["score"] = 3
        self.assertEqual(codes(answer=answer, feedback=fb), [])

    def test_spacing_differences_do_not_matter_when_quoting(self):
        answer = ANSWER.replace("weil ich muss", "weil  ich\nmuss")
        self.assertEqual(codes(answer=answer), [])


class Structure(unittest.TestCase):
    def test_a_missing_field_is_a_schema_problem(self):
        fb = copy.deepcopy(FEEDBACK)
        del fb["summary"]
        self.assertEqual(codes(feedback=fb), ["schema"])

    def test_a_score_above_three_is_a_schema_problem(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["scores"]["vocabulary"]["score"] = 4
        self.assertEqual(codes(feedback=fb), ["schema"])

    def test_an_unknown_error_type_is_a_schema_problem(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["corrections"][0]["type"] = "grammar"
        self.assertEqual(codes(feedback=fb), ["schema"])

    def test_schema_problems_stop_the_other_checks(self):
        self.assertEqual(codes(feedback={"version": 1}), ["schema"])

    def test_one_point_status_per_task_point(self):
        fb = edited(points=["covered"])
        self.assertIn("points-count", codes(feedback=fb))


class Corrections(unittest.TestCase):
    def test_original_must_be_quoted_from_the_answer(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["corrections"][0]["original"] = "weil ich muss arbeiten am Samstag"
        self.assertEqual(codes(feedback=fb), ["original-not-in-answer"])

    def test_a_correction_must_change_something(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["corrections"][0]["corrected"] = "weil ich muss arbeiten"
        self.assertIn("no-change", codes(feedback=fb))

    def test_the_correction_must_appear_in_the_corrected_text(self):
        fb = edited(correctedText=ANSWER.replace("weil ich muss arbeiten", "da ich arbeiten muss"))
        self.assertEqual(codes(feedback=fb), ["corrected-not-in-text"])

    def test_corrections_may_not_overlap(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["corrections"].append(
            {
                "original": "muss arbeiten.",
                "corrected": "arbeiten muss.",
                "type": "verb-position",
                "severity": "error",
                "explain": reason(),
            }
        )
        self.assertIn("overlap", codes(feedback=fb))

    def test_text_may_not_change_without_a_correction(self):
        fb = edited(corrections=[], correctedText=ANSWER.replace("Rafi", "Rafi Ahmed"), practice=[])
        fb["scores"]["accuracy"]["score"] = 3
        self.assertEqual(codes(feedback=fb), ["text-changed-without-correction"])

    def test_corrections_must_be_applied_to_the_text(self):
        fb = edited(correctedText=ANSWER)
        self.assertIn("corrected-not-in-text", codes(feedback=fb))


class Scores(unittest.TestCase):
    def test_task_score_follows_the_points(self):
        cases = [
            (["covered", "covered", "covered"], 3),
            (["covered", "covered", "partly"], 2),
            (["covered", "covered", "missing"], 2),
            (["covered", "partly", "partly"], 2),
            (["covered", "missing", "missing"], 1),
            (["partly", "partly", "missing"], 1),
            (["missing", "missing", "missing"], 0),
            (["covered", "covered", "covered", "missing"], 2),
        ]
        for points, expected in cases:
            with self.subTest(points=points):
                self.assertEqual(task_score(points), expected)

    def test_a_task_score_that_ignores_the_points_is_flagged(self):
        fb = edited(points=["covered", "missing"])
        self.assertEqual(codes(feedback=fb), ["task-score"])

    def test_a_much_too_short_answer_scores_at_most_one_for_the_task(self):
        task = copy.deepcopy(TASK)
        task["words"] = {"min": 40, "max": 60}
        self.assertEqual(codes(task=task), ["too-short"])

    def test_an_error_that_hides_the_meaning_caps_accuracy_at_one(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["corrections"][0]["severity"] = "meaning"
        self.assertEqual(codes(feedback=fb), ["accuracy-score"])

    def test_no_errors_means_full_accuracy(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["corrections"][0]["severity"] = "style"
        self.assertEqual(codes(feedback=fb), ["accuracy-score"])

    def test_errors_mean_less_than_full_accuracy(self):
        fb = copy.deepcopy(FEEDBACK)
        fb["scores"]["accuracy"]["score"] = 3
        self.assertEqual(codes(feedback=fb), ["accuracy-score"])


class Practice(unittest.TestCase):
    def test_practice_must_name_a_real_grammar_lesson(self):
        self.assertEqual(codes(feedback=edited(practice=["verb-second"])), ["practice-slug"])

    def test_practice_may_not_be_above_the_task_level(self):
        self.assertEqual(codes(feedback=edited(practice=["dative"])), ["practice-level"])


class Languages(unittest.TestCase):
    def test_bengali_fields_must_be_in_bengali(self):
        fb = edited(summary=reason("Good.", "Good."))
        self.assertEqual(codes(feedback=fb), ["bn-script"])

    def test_english_fields_must_not_be_in_bengali(self):
        fb = edited(praise=reason("ভালো।", "ভালো।"))
        self.assertEqual(codes(feedback=fb), ["en-script"])

    def test_bengali_fields_must_not_slip_into_hindi(self):
        # Run 1 wrote Devanagari words (Hindi) into Bengali sentences.
        fb = edited(praise=reason("Clear.", "शुरु আর শেষ পরিষ্কার।"))
        self.assertEqual(codes(feedback=fb), ["bn-devanagari"])

    def test_the_danda_is_bengali_punctuation_too(self):
        # U+0964 sits in the Devanagari block but Bengali uses it as its full stop.
        fb = edited(praise=reason("Clear.", "পরিষ্কার। খুব ভালো॥"))
        self.assertEqual(codes(feedback=fb), [])


class Explanations(unittest.TestCase):
    def test_a_false_grammar_rule_is_a_problem(self):
        feedback = copy.deepcopy(FEEDBACK)
        feedback["corrections"][0]["explain"] = reason("After weil the verb comes second.", "weil-এর পরে ক্রিয়া দ্বিতীয়।")
        self.assertIn("explain-after", codes(feedback=feedback))

    def test_a_true_rule_is_not(self):
        self.assertEqual(codes(), [])


class Helpers(unittest.TestCase):
    def test_word_count_counts_words_not_punctuation(self):
        self.assertEqual(word_count("Hallo Jonas, wie geht's? – Gut!"), 5)

    def test_grammar_slugs_come_from_the_content_samples(self):
        slugs = load_grammar_slugs(HERE.parent.parent / "content-samples" / "grammar")
        self.assertEqual(slugs.get("word-order-and-questions"), "A1")
        self.assertEqual(slugs.get("dative"), "A2")


class Examples(unittest.TestCase):
    """Every worked example in examples/ must pass, so the examples never drift from the rules."""

    def test_there_are_worked_examples(self):
        self.assertGreaterEqual(len(list((HERE / "examples").glob("*.json"))), 3)

    def test_example_paths_cover_worked_examples_and_data(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            for rel in ("examples/a.json", "data/a1-message-003/01.json", "data/notes.txt"):
                (base / rel).parent.mkdir(parents=True, exist_ok=True)
                (base / rel).write_text("{}", encoding="utf-8")
            found = [p.relative_to(base).as_posix() for p in example_paths(base)]
            self.assertEqual(found, ["examples/a.json", "data/a1-message-003/01.json"])

    def test_every_example_passes(self):
        slugs = load_grammar_slugs(HERE.parent.parent / "content-samples" / "grammar")
        tasks = load_tasks()
        for path in example_paths():
            with self.subTest(example=str(path.relative_to(HERE))):
                problems = check_file(path, slugs, tasks)
                self.assertEqual([str(p) for p in problems], [])

    def test_example_ids_match_file_names(self):
        for path in sorted((HERE / "examples").glob("*.json")):
            with self.subTest(example=path.name):
                data = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual(data["task"]["id"], path.stem)


if __name__ == "__main__":
    unittest.main()
