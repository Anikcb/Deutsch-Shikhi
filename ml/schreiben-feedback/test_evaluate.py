"""Tests for the evaluation script. Run: python3 -m unittest -v

evaluate.py compares what a model wrote with the reference feedback. It must never crash on bad
model output (that is the normal case for an untrained model), and every number in the report
must mean what its name says, or we would train towards the wrong thing.
"""

import copy
import json
import tempfile
import unittest
from pathlib import Path

from build_dataset import assign_splits
from check_feedback import check, example_paths, load_grammar_slugs
from evaluate import (
    aggregate,
    format_report,
    main,
    no_change_feedback,
    parse_output,
    read_predictions,
    references,
    score_one,
)

HERE = Path(__file__).parent
SLUGS = load_grammar_slugs()
# Three corrections, all "error"; the first is "weil ich muss arbeiten am Samstag".
EXAMPLE = json.loads((HERE / "examples" / "a1-message-001.json").read_text(encoding="utf-8"))
REF_FIXES = [c for c in EXAMPLE["feedback"]["corrections"] if c["severity"] != "style"]


def output(feedback):
    return json.dumps(feedback, ensure_ascii=False)


def edited(**changes):
    feedback = copy.deepcopy(EXAMPLE["feedback"])
    feedback.update(changes)
    return feedback


def score(feedback_or_text, example=EXAMPLE):
    text = feedback_or_text if isinstance(feedback_or_text, str) else output(feedback_or_text)
    return score_one(example, text, SLUGS)


class ParseOutput(unittest.TestCase):
    def test_plain_json(self):
        self.assertEqual(parse_output('{"a": 1}'), {"a": 1})

    def test_json_in_a_code_fence(self):
        self.assertEqual(parse_output('```json\n{"a": 1}\n```'), {"a": 1})

    def test_json_with_chatter_around_it(self):
        self.assertEqual(parse_output('Here is the feedback:\n{"a": {"b": 2}}\nHope it helps!'), {"a": {"b": 2}})

    def test_not_json_is_none(self):
        self.assertIsNone(parse_output("Sehr gut, weiter so!"))
        self.assertIsNone(parse_output('{"a": 1'))
        self.assertIsNone(parse_output(""))

    def test_json_that_is_not_an_object_is_none(self):
        self.assertIsNone(parse_output("[1, 2]"))


class ScoreOne(unittest.TestCase):
    def test_the_reference_itself_scores_perfectly(self):
        r = score(EXAMPLE["feedback"])
        self.assertTrue(r["parsed"])
        self.assertTrue(r["valid"])
        self.assertTrue(all(pred == ref for pred, ref in r["scores"].values()))
        self.assertEqual((r["points_right"], r["points_total"]), (3, 3))
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (len(REF_FIXES), 0, 0))
        self.assertTrue(r["corrected_exact"])

    def test_output_that_is_not_json_misses_everything(self):
        r = score("Das ist gut.")
        self.assertFalse(r["parsed"])
        self.assertFalse(r["valid"])
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (0, 0, len(REF_FIXES)))
        self.assertEqual(r["points_right"], 0)
        self.assertTrue(all(pred is None for pred, _ in r["scores"].values()))

    def test_json_that_breaks_the_rubric_is_parsed_but_not_valid(self):
        broken = edited()
        del broken["praise"]
        r = score(broken)
        self.assertTrue(r["parsed"])
        self.assertFalse(r["valid"])
        self.assertIn("schema", r["problems"])
        self.assertEqual(r["scores"]["accuracy"], (2, 2))  # Still compared where present.

    def test_garbage_inside_the_json_does_not_crash(self):
        for weird in [{"scores": "high"}, {"scores": {"task": 3}}, {"corrections": [1, "x"]}, {"points": None}]:
            with self.subTest(weird=weird):
                r = score(edited(**weird))
                self.assertFalse(r["valid"])

    def test_a_missed_correction_is_a_false_negative(self):
        r = score(edited(corrections=EXAMPLE["feedback"]["corrections"][:1]))
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (1, 0, len(REF_FIXES) - 1))

    def test_a_correction_on_a_slightly_different_span_still_counts(self):
        fixes = copy.deepcopy(EXAMPLE["feedback"]["corrections"])
        fixes[0]["original"], fixes[0]["corrected"] = "ich muss arbeiten", "ich arbeiten muss"
        r = score(edited(corrections=fixes))
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (len(REF_FIXES), 0, 0))

    def test_a_correction_of_correct_text_is_a_false_positive(self):
        fixes = copy.deepcopy(EXAMPLE["feedback"]["corrections"])
        fixes.insert(0, {**fixes[0], "original": "Hallo Jonas", "corrected": "Lieber Jonas"})
        r = score(edited(corrections=fixes))
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (len(REF_FIXES), 1, 0))

    def test_a_quote_that_is_not_in_the_answer_is_a_false_positive(self):
        fixes = copy.deepcopy(EXAMPLE["feedback"]["corrections"])
        fixes.append({**fixes[0], "original": "ich bin müde", "corrected": "ich bin sehr müde"})
        r = score(edited(corrections=fixes))
        self.assertEqual(r["fp"], 1)

    def test_one_prediction_matches_at_most_one_reference(self):
        whole = {**EXAMPLE["feedback"]["corrections"][0], "original": EXAMPLE["answer"], "corrected": "x"}
        r = score(edited(corrections=[whole]))
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (1, 0, len(REF_FIXES) - 1))

    def test_style_notes_are_left_out_on_both_sides(self):
        fixes = copy.deepcopy(EXAMPLE["feedback"]["corrections"])
        fixes.insert(0, {**fixes[0], "original": "Hallo Jonas", "corrected": "Lieber Jonas", "severity": "style"})
        r = score(edited(corrections=fixes))
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (len(REF_FIXES), 0, 0))

    def test_meaning_errors_are_counted_on_their_own(self):
        example = copy.deepcopy(EXAMPLE)
        example["feedback"]["corrections"][1]["severity"] = "meaning"
        caught = score(example["feedback"], example)
        self.assertEqual((caught["meaning_found"], caught["meaning_total"]), (1, 1))
        missed = score(edited(corrections=EXAMPLE["feedback"]["corrections"][:1]), example)
        self.assertEqual((missed["meaning_found"], missed["meaning_total"]), (0, 1))

    def test_scores_and_points_are_compared_one_by_one(self):
        scores = copy.deepcopy(EXAMPLE["feedback"]["scores"])
        scores["coherence"]["score"] = 1
        r = score(edited(scores=scores, points=["covered", "missing", "covered"]))
        self.assertEqual(r["scores"]["coherence"], (1, EXAMPLE["feedback"]["scores"]["coherence"]["score"]))
        self.assertEqual(r["points_right"], 2)

    def test_the_corrected_text_is_compared_ignoring_line_breaks(self):
        r = score(edited(correctedText=EXAMPLE["feedback"]["correctedText"].replace(" ", "\n", 1)))
        self.assertTrue(r["corrected_exact"])
        self.assertFalse(score(edited(correctedText=EXAMPLE["answer"]))["corrected_exact"])


class Aggregate(unittest.TestCase):
    def test_perfect_predictions_give_a_perfect_report(self):
        report = aggregate([score(EXAMPLE["feedback"])] * 2)
        self.assertEqual(report["n"], 2)
        self.assertEqual(report["parsed"], 1.0)
        self.assertEqual(report["valid"], 1.0)
        self.assertEqual(report["corrections"]["f1"], 1.0)
        for name in ("task", "coherence", "vocabulary", "accuracy"):
            self.assertEqual(report["scores"][name], {"exact": 1.0, "within_one": 1.0, "mae": 0.0})

    def test_unparsed_outputs_count_as_wrong_not_as_skipped(self):
        report = aggregate([score(EXAMPLE["feedback"]), score("kaputt")])
        self.assertEqual(report["parsed"], 0.5)
        self.assertEqual(report["scores"]["task"]["exact"], 0.5)
        self.assertEqual(report["scores"]["task"]["mae"], 0.0)  # Only over outputs that have a score.
        self.assertEqual(report["points"], 0.5)
        self.assertEqual(report["corrections"]["recall"], 0.5)

    def test_off_by_one_is_within_one_but_not_exact(self):
        scores = copy.deepcopy(EXAMPLE["feedback"]["scores"])
        scores["vocabulary"]["score"] -= 1
        report = aggregate([score(edited(scores=scores))])
        self.assertEqual(report["scores"]["vocabulary"], {"exact": 0.0, "within_one": 1.0, "mae": 1.0})

    def test_precision_is_none_when_nothing_was_predicted(self):
        report = aggregate([score(edited(corrections=[]))])
        self.assertIsNone(report["corrections"]["precision"])
        self.assertEqual(report["corrections"]["recall"], 0.0)
        self.assertEqual(report["corrections"]["f1"], 0.0)

    def test_meaning_recall_is_none_without_meaning_errors(self):
        self.assertIsNone(aggregate([score(EXAMPLE["feedback"])])["meaning_recall"])


def with_false_rule():
    feedback = edited()
    feedback["corrections"][0]["explain"]["en"] = "After weil the verb comes second."
    return feedback


class FalseRules(unittest.TestCase):
    def test_corrections_with_a_false_rule_are_counted(self):
        result = score(with_false_rule())
        total = len(EXAMPLE["feedback"]["corrections"])
        self.assertEqual((result["rules_false"], result["rules_total"]), (1, total))
        self.assertIn("explain-after", result["problems"])

    def test_the_reference_has_none(self):
        result = score(EXAMPLE["feedback"])
        self.assertEqual(result["rules_false"], 0)

    def test_unparsed_output_has_no_rules(self):
        result = score("no json")
        self.assertEqual((result["rules_false"], result["rules_total"]), (0, 0))

    def test_the_report_gives_the_share_over_all_corrections(self):
        report = aggregate([score(with_false_rule()), score(EXAMPLE["feedback"])])
        total = 2 * len(EXAMPLE["feedback"]["corrections"])
        self.assertEqual(report["false_rules"], {"false": 1, "total": total, "rate": 1 / total})
        self.assertIn("false rules", format_report(report, "t"))

    def test_repair_drops_them(self):
        result = score_one(EXAMPLE, output(with_false_rule()), SLUGS, repair=True)
        self.assertEqual(result["rules_false"], 0)
        self.assertIn("false-rule", result["repairs"])


class NoChangeBaseline(unittest.TestCase):
    """The floor: 'everything is fine'. A model must beat it to be worth anything."""

    def test_it_passes_the_checker_for_every_example(self):
        for path in example_paths():
            example = json.loads(path.read_text(encoding="utf-8"))
            with self.subTest(path=str(path.relative_to(HERE))):
                feedback = no_change_feedback(example["task"], example["answer"])
                self.assertEqual([str(p) for p in check(example["task"], example["answer"], feedback, SLUGS)], [])

    def test_it_finds_no_errors(self):
        r = score(no_change_feedback(EXAMPLE["task"], EXAMPLE["answer"]))
        self.assertTrue(r["valid"])
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (0, 0, len(REF_FIXES)))


class References(unittest.TestCase):
    def test_the_valid_split_is_the_one_the_builder_uses(self):
        examples = [json.loads(p.read_text(encoding="utf-8")) for p in example_paths()]
        expected = len(assign_splits(examples)["valid"])
        refs = references("valid")
        self.assertEqual(len(refs), expected)
        self.assertTrue(all(ref["review"]["german"] != "teacher-checked" for ref in refs.values()))

    def test_ids_are_paths_without_the_suffix(self):
        refs = references("valid")
        some_id = next(iter(refs))
        self.assertTrue((HERE / f"{some_id}.json").exists())


class Predictions(unittest.TestCase):
    def write(self, lines):
        tmp = tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False, encoding="utf-8")
        tmp.write("".join(json.dumps(line, ensure_ascii=False) + "\n" for line in lines))
        tmp.close()
        self.addCleanup(Path(tmp.name).unlink)
        return Path(tmp.name)

    def test_predictions_are_read_by_id(self):
        path = self.write([{"id": "a", "output": "{}"}, {"id": "b", "output": "x"}])
        self.assertEqual(read_predictions(path, {"a", "b"}), {"a": "{}", "b": "x"})

    def test_a_missing_prediction_is_an_empty_output(self):
        path = self.write([{"id": "a", "output": "{}"}])
        self.assertEqual(read_predictions(path, {"a", "b"}), {"a": "{}", "b": ""})

    def test_an_unknown_id_is_an_error(self):
        path = self.write([{"id": "zzz", "output": "{}"}])
        with self.assertRaises(ValueError):
            read_predictions(path, {"a"})


class Repair(unittest.TestCase):
    """With repair on, the output is scored after repair.py has fixed its mechanical rule breaks."""

    def no_change_output(self):
        fixes = copy.deepcopy(EXAMPLE["feedback"]["corrections"])
        fixes.insert(0, {**fixes[0], "original": "Hallo Jonas", "corrected": "Hallo Jonas", "type": "word-order"})
        return output(edited(corrections=fixes))

    def test_without_repair_a_correction_that_changes_nothing_is_invalid(self):
        r = score_one(EXAMPLE, self.no_change_output(), SLUGS)
        self.assertFalse(r["valid"])
        self.assertEqual(r["fp"], 1)
        self.assertEqual(r["repairs"], [])

    def test_with_repair_it_is_dropped_and_the_output_passes(self):
        r = score_one(EXAMPLE, self.no_change_output(), SLUGS, repair=True)
        self.assertTrue(r["valid"])
        self.assertEqual((r["tp"], r["fp"], r["fn"]), (len(REF_FIXES), 0, 0))
        self.assertEqual(r["repairs"], ["no-change"])

    def test_repair_leaves_unparsed_output_unparsed(self):
        r = score_one(EXAMPLE, "not json", SLUGS, repair=True)
        self.assertFalse(r["parsed"])
        self.assertEqual(r["repairs"], [])

    def test_the_report_counts_repaired_outputs_and_each_fix(self):
        results = [score_one(EXAMPLE, self.no_change_output(), SLUGS, repair=True),
                   score_one(EXAMPLE, output(EXAMPLE["feedback"]), SLUGS, repair=True)]
        report = aggregate(results)
        self.assertEqual(report["repaired"], 0.5)
        self.assertEqual(report["repairs"], {"no-change": 1})


class CommandLine(unittest.TestCase):
    def test_repair_on_the_references_changes_nothing(self):
        refs = references("valid")
        lines = [{"id": i, "output": json.dumps(ex["feedback"], ensure_ascii=False)} for i, ex in refs.items()]
        with tempfile.TemporaryDirectory() as tmp:
            preds = Path(tmp) / "preds.jsonl"
            preds.write_text("".join(json.dumps(l, ensure_ascii=False) + "\n" for l in lines), encoding="utf-8")
            code, report = self.run_main("--split", "valid", "--predictions", str(preds), "--repair")
        self.assertEqual(code, 0)
        self.assertEqual(report["valid"], 1.0)
        self.assertEqual(report["repaired"], 0.0)
        self.assertIn("repaired", report["title"])

    def run_main(self, *args):
        with tempfile.TemporaryDirectory() as tmp:
            report_path = Path(tmp) / "report.json"
            code = main([*args, "--report", str(report_path)])
            return code, json.loads(report_path.read_text(encoding="utf-8"))

    def test_the_baseline_runs_on_the_valid_split(self):
        code, report = self.run_main("--split", "valid", "--baseline", "no-change")
        self.assertEqual(code, 0)
        self.assertEqual(report["n"], len(references("valid")))
        self.assertEqual(report["valid"], 1.0)
        self.assertEqual(report["corrections"]["recall"], 0.0)

    def test_predictions_equal_to_the_references_score_perfectly(self):
        refs = references("valid")
        lines = [{"id": i, "output": json.dumps(ex["feedback"], ensure_ascii=False)} for i, ex in refs.items()]
        with tempfile.TemporaryDirectory() as tmp:
            preds = Path(tmp) / "preds.jsonl"
            preds.write_text("".join(json.dumps(l, ensure_ascii=False) + "\n" for l in lines), encoding="utf-8")
            code, report = self.run_main("--split", "valid", "--predictions", str(preds))
        self.assertEqual(code, 0)
        self.assertEqual(report["valid"], 1.0)
        self.assertEqual(report["corrections"]["f1"], 1.0)
        self.assertEqual(report["corrected_text_exact"], 1.0)


    def test_ids_from_scores_only_the_examples_in_that_file(self):
        some = sorted(references("valid"))[:2]
        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / "sample.jsonl"
            sample.write_text("".join(json.dumps({"id": i, "output": ""}) + "\n" for i in some), encoding="utf-8")
            code, report = self.run_main("--split", "valid", "--baseline", "no-change", "--ids-from", str(sample))
        self.assertEqual(code, 0)
        self.assertEqual(report["n"], 2)
        self.assertEqual(sorted(report["examples"]), some)

    def test_ids_from_with_an_unknown_id_is_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / "sample.jsonl"
            sample.write_text(json.dumps({"id": "data/zzz/01", "output": ""}) + "\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                self.run_main("--split", "valid", "--baseline", "no-change", "--ids-from", str(sample))

    def test_full_predictions_can_be_scored_on_a_sample(self):
        refs = references("valid")
        some = sorted(refs)[:3]
        with tempfile.TemporaryDirectory() as tmp:
            preds, sample = Path(tmp) / "preds.jsonl", Path(tmp) / "sample.jsonl"
            preds.write_text("".join(json.dumps({"id": i, "output": json.dumps(ex["feedback"], ensure_ascii=False)}) + "\n"
                                     for i, ex in refs.items()), encoding="utf-8")
            sample.write_text("".join(json.dumps({"id": i, "output": ""}) + "\n" for i in some), encoding="utf-8")
            code, report = self.run_main("--split", "valid", "--predictions", str(preds), "--ids-from", str(sample))
        self.assertEqual(report["n"], 3)
        self.assertEqual(report["valid"], 1.0)

if __name__ == "__main__":
    unittest.main()
