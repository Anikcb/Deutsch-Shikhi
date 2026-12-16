"""Tests for the repair step. Run: python3 -m unittest -v

repair.py fixes the mechanical rule breaks a feedback model makes (Kaggle run 1): corrections that
change nothing, invented correction types and lesson slugs, quotes that are not in the answer,
a corrected text that does not match the corrections, and scores that do not follow the rubric.
It must never touch feedback that already passes, and never invent German or Bengali text.
"""

import copy
import json
import unittest

from check_feedback import check, example_paths, load_grammar_slugs
from repair import repair
from test_check_feedback import ANSWER, FEEDBACK, TASK, reason

SLUGS = {
    "word-order-and-questions": "A1",
    "regular-verbs-present": "A1",
    "accusative": "A1",
    "dative": "A2",
}


def correction(original, corrected, type_="verb-position", severity="error"):
    return {
        "original": original,
        "corrected": corrected,
        "type": type_,
        "severity": severity,
        "explain": reason("Explanation.", "ব্যাখ্যা।"),
    }


def feedback(**changes):
    f = copy.deepcopy(FEEDBACK)
    f.update(changes)
    return f


def run(f, task=TASK, answer=ANSWER):
    return repair(task, answer, f, SLUGS)


def codes(f, task=TASK, answer=ANSWER):
    return sorted({p.code for p in check(task, answer, f, SLUGS)})


class TestNothingToRepair(unittest.TestCase):
    def test_valid_feedback_comes_back_unchanged(self):
        fixed, fixes = run(FEEDBACK)
        self.assertEqual(fixed, FEEDBACK)
        self.assertEqual(fixes, [])

    def test_the_input_is_never_changed(self):
        f = feedback(practice=["no-such-lesson"])
        before = copy.deepcopy(f)
        run(f)
        self.assertEqual(f, before)

    def test_output_that_is_not_an_object_comes_back_as_it_is(self):
        for value in (None, [], "text", 3):
            self.assertEqual(run(value), (value, []))

    def test_garbage_inside_the_object_does_not_crash(self):
        for f in (
            {},
            {"corrections": "none", "scores": [], "points": 3, "practice": None},
            feedback(corrections=[None, 5, {"original": 3}]),
            feedback(scores={"task": "high"}),
        ):
            run(f)  # Must not raise.

    def test_every_training_example_is_left_alone(self):
        tasks_level = {}
        slugs = load_grammar_slugs()
        for path in example_paths():
            data = json.loads(path.read_text(encoding="utf-8"))
            fixed, fixes = repair(data["task"], data["answer"], data["feedback"], slugs)
            self.assertEqual(fixes, [], path)
            self.assertEqual(fixed, data["feedback"], path)
            tasks_level[data["task"]["id"]] = data["task"]["level"]
        self.assertGreater(len(tasks_level), 0)


class TestCorrectionTypes(unittest.TestCase):
    def test_known_misspellings_map_to_the_rubric_type(self):
        for invented, expected in [
            ("word-order", "verb-position"),
            ("missing-article", "article"),
            ("verb-ending", "verb-form"),
            ("tense", "verb-form"),
            ("comparison", "word-choice"),
        ]:
            f = feedback()
            f["corrections"][0]["type"] = invented
            fixed, fixes = run(f)
            self.assertEqual(fixed["corrections"][0]["type"], expected, invented)
            self.assertIn("type", fixes)
            self.assertEqual(codes(fixed), [])

    def test_capitalization_maps_to_capitalisation(self):
        answer = ANSWER.replace("Viele Grüße", "viele Grüße")
        f = feedback(corrections=FEEDBACK["corrections"] + [
            correction("viele Grüße", "Viele Grüße", "capitalization")])
        fixed, fixes = run(f, answer=answer)
        self.assertEqual(fixed["corrections"][1]["type"], "capitalisation")
        self.assertIn("type", fixes)
        self.assertEqual(codes(fixed, answer=answer), [])

    def test_a_capitalisation_fix_that_changes_words_is_dropped(self):
        f = feedback()
        f["corrections"][0]["type"] = "capitalization"
        fixed, fixes = run(f)
        self.assertEqual(fixed["corrections"], [])
        self.assertIn("false-rule", fixes)
        self.assertEqual(codes(fixed), [])

    def test_an_unknown_type_becomes_word_choice(self):
        f = feedback()
        f["corrections"][0]["type"] = "mystery"
        fixed, _ = run(f)
        self.assertEqual(fixed["corrections"][0]["type"], "word-choice")


class TestCorrections(unittest.TestCase):
    def test_a_correction_that_changes_nothing_is_dropped(self):
        f = feedback(corrections=FEEDBACK["corrections"] + [correction("danke für die Einladung", "danke für die Einladung")])
        fixed, fixes = run(f)
        self.assertEqual(fixed["corrections"], FEEDBACK["corrections"])
        self.assertIn("no-change", fixes)
        self.assertEqual(codes(fixed), [])

    def test_a_quote_that_is_not_in_the_answer_is_dropped(self):
        f = feedback(corrections=FEEDBACK["corrections"] + [correction("die Pizza ist", "ist die Pizza")])
        fixed, fixes = run(f)
        self.assertEqual(fixed["corrections"], FEEDBACK["corrections"])
        self.assertIn("original-not-in-answer", fixes)

    def test_a_quote_across_a_line_break_still_counts(self):
        answer = ANSWER.replace("weil ich muss", "weil ich\nmuss")
        f = feedback(correctedText=answer.replace("weil ich\nmuss arbeiten", "weil ich arbeiten muss"))
        fixed, fixes = run(f, answer=answer)
        self.assertEqual(fixes, [])
        self.assertEqual(codes(fixed, answer=answer), [])

    def test_an_overlapping_correction_is_dropped(self):
        f = feedback(corrections=FEEDBACK["corrections"] + [correction("ich muss", "muss ich")])
        fixed, fixes = run(f)
        self.assertEqual(fixed["corrections"], FEEDBACK["corrections"])
        self.assertIn("overlap", fixes)

    def test_corrections_are_put_in_answer_order(self):
        first = correction("Hallo Jonas,", "Hallo Jonas!", "punctuation", "style")
        f = feedback(corrections=FEEDBACK["corrections"] + [first],
                     correctedText=FEEDBACK["correctedText"].replace("Hallo Jonas,", "Hallo Jonas!"))
        fixed, fixes = run(f)
        self.assertEqual([c["original"] for c in fixed["corrections"]], ["Hallo Jonas,", "weil ich muss arbeiten"])
        self.assertIn("order", fixes)
        self.assertEqual(codes(fixed), [])


class TestCorrectedText(unittest.TestCase):
    def test_it_is_rebuilt_from_the_corrections(self):
        f = feedback(correctedText="Hallo Jonas, danke. Ich komme nicht.")
        fixed, fixes = run(f)
        self.assertEqual(fixed["correctedText"], FEEDBACK["correctedText"])
        self.assertIn("corrected-text", fixes)

    def test_without_corrections_it_is_the_answer(self):
        f = feedback(corrections=[], correctedText=FEEDBACK["correctedText"],
                     scores={**FEEDBACK["scores"], "accuracy": {"score": 3, "reason": reason()}})
        fixed, fixes = run(f)
        self.assertEqual(fixed["correctedText"], ANSWER)
        self.assertEqual(fixes, ["corrected-text"])

    def test_line_breaks_in_a_matching_text_are_kept(self):
        answer = ANSWER.replace("Viele Grüße", "\nViele Grüße")
        text = FEEDBACK["correctedText"].replace("Viele Grüße", "\nViele Grüße")
        fixed, fixes = run(feedback(correctedText=text), answer=answer)
        self.assertEqual(fixed["correctedText"], text)
        self.assertEqual(fixes, [])


class TestPractice(unittest.TestCase):
    def test_unknown_lessons_are_dropped(self):
        fixed, fixes = run(feedback(practice=["word-formation", "word-order-and-questions"]))
        self.assertEqual(fixed["practice"], ["word-order-and-questions"])
        self.assertIn("practice", fixes)

    def test_close_names_map_to_the_real_lesson(self):
        fixed, _ = run(feedback(practice=["regular-verbs"]))
        self.assertEqual(fixed["practice"], ["regular-verbs-present"])

    def test_lessons_above_the_task_level_are_dropped(self):
        fixed, _ = run(feedback(practice=["dative", "accusative"]))
        self.assertEqual(fixed["practice"], ["accusative"])

    def test_repeats_go_and_at_most_two_stay(self):
        fixed, _ = run(feedback(practice=["accusative", "accusative", "word-order-and-questions", "regular-verbs-present"]))
        self.assertEqual(fixed["practice"], ["accusative", "word-order-and-questions"])
        self.assertEqual(codes(fixed), [])


class TestScores(unittest.TestCase):
    def scored(self, name, value, **changes):
        f = feedback(**changes)
        f["scores"][name] = {"score": value, "reason": reason()}
        return f

    def test_the_task_score_follows_the_points(self):
        fixed, fixes = run(self.scored("task", 3, points=["covered", "missing"]))
        self.assertEqual(fixed["scores"]["task"]["score"], 1)
        self.assertIn("task-score", fixes)

    def test_a_very_short_answer_caps_the_task_score(self):
        answer = "Danke, weil ich muss arbeiten."
        f = feedback(correctedText="Danke, weil ich arbeiten muss.")
        task = {**TASK, "words": {"min": 20, "max": 40}}
        fixed, _ = run(f, task=task, answer=answer)
        self.assertEqual(fixed["scores"]["task"]["score"], 1)
        self.assertEqual(codes(fixed, task=task, answer=answer), [])

    def test_a_wrong_number_of_points_is_left_for_the_checker(self):
        f = self.scored("task", 3, points=["covered"])
        fixed, _ = run(f)
        self.assertEqual(fixed["scores"]["task"]["score"], 3)
        self.assertIn("points-count", codes(fixed))

    def test_a_meaning_error_caps_accuracy_at_one(self):
        f = feedback()
        f["corrections"][0]["severity"] = "meaning"
        fixed, fixes = run(f)
        self.assertEqual(fixed["scores"]["accuracy"]["score"], 1)
        self.assertIn("accuracy-score", fixes)

    def test_errors_rule_out_full_accuracy(self):
        fixed, _ = run(self.scored("accuracy", 3))
        self.assertEqual(fixed["scores"]["accuracy"]["score"], 2)

    def test_no_errors_left_means_full_accuracy(self):
        f = feedback(corrections=[correction("danke", "danke")], correctedText=ANSWER)
        f["scores"]["accuracy"]["score"] = 1
        fixed, fixes = run(f)
        self.assertEqual(fixed["corrections"], [])
        self.assertEqual(fixed["scores"]["accuracy"]["score"], 3)
        self.assertEqual(codes(fixed), [])


class TestFalseRules(unittest.TestCase):
    def test_a_correction_explained_with_a_false_rule_is_dropped(self):
        f = feedback()
        f["corrections"][0]["explain"] = reason("After weil the verb comes second.", "weil-এর পরে ক্রিয়া দ্বিতীয়।")
        self.assertIn("explain-after", codes(f))
        fixed, fixes = run(f)
        self.assertEqual(fixed["corrections"], [])
        self.assertIn("false-rule", fixes)
        self.assertEqual(fixed["correctedText"], ANSWER)
        self.assertEqual(fixed["scores"]["accuracy"]["score"], 3)
        self.assertEqual(codes(fixed), [])

    def test_a_correction_with_a_true_rule_stays(self):
        fixed, fixes = run(feedback())
        self.assertEqual(fixed["corrections"], FEEDBACK["corrections"])
        self.assertNotIn("false-rule", fixes)


class TestWhatItCannotRepair(unittest.TestCase):
    def test_devanagari_in_the_bengali_is_left_for_the_checker(self):
        f = feedback(praise=reason("Clear greeting.", "शुरु আর শেষ পরিষ্কার।"))
        fixed, _ = run(f)
        self.assertEqual(fixed["praise"], f["praise"])
        self.assertIn("bn-devanagari", codes(fixed))

    def test_a_missing_field_is_left_for_the_checker(self):
        f = feedback()
        del f["summary"]
        fixed, _ = run(f)
        self.assertIn("schema", codes(fixed))


class TestRunOneMistakesTogether(unittest.TestCase):
    def test_feedback_with_every_mechanical_mistake_passes_after_repair(self):
        f = feedback(
            corrections=[
                correction("danke für die Einladung", "danke für die Einladung", "word-order"),
                correction("weil ich muss arbeiten", "weil ich arbeiten muss", "word-order"),
                correction("möchtest du mit mir feiern", "möchtest du feiern"),
            ],
            correctedText="Hallo Jonas, danke. Ich kann nicht kommen.",
            practice=["weil-and-dass", "accusative-and-dative", "word-order-and-questions"],
        )
        f["scores"]["task"]["score"] = 2
        f["scores"]["accuracy"]["score"] = 3
        self.assertNotEqual(codes(f), [])
        fixed, fixes = run(f)
        self.assertEqual(codes(fixed), [])
        self.assertEqual([(c["original"], c["corrected"], c["type"]) for c in fixed["corrections"]],
                         [("weil ich muss arbeiten", "weil ich arbeiten muss", "verb-position")])
        self.assertEqual(fixed["correctedText"], FEEDBACK["correctedText"])
        self.assertEqual(fixed["practice"], ["word-order-and-questions"])
        self.assertEqual(fixes, ["no-change", "type", "original-not-in-answer", "corrected-text",
                                 "practice", "task-score", "accuracy-score"])
        self.assertEqual(fixed["scores"]["task"]["score"], 3)
        self.assertEqual(fixed["scores"]["accuracy"]["score"], 2)


if __name__ == "__main__":
    unittest.main()
