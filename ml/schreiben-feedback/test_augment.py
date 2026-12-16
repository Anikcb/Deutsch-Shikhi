"""Tests for the error generator. Run: python3 -m unittest -v

augment.py takes the corrected (error-free) text of a training example and puts typical learner
errors back in by rule, with an explanation that states the rule correctly. Every generated
example must pass the checker, only training tasks are used (validation stays hand-written), and
the output must be the same every time.
"""

import json
import re
import unittest
from pathlib import Path

import augment
from augment import EDITS, candidate_edits, make_variant, sources
from build_dataset import assign_splits
from check_feedback import BENGALI, check, check_file, example_paths, load_grammar_slugs, load_tasks

HERE = Path(__file__).parent
SLUGS = load_grammar_slugs()
TASKS = load_tasks()
A1 = TASKS["a1-message-001"]
A2_FORMAL = next(t for t in TASKS.values() if t["level"] == "A2" and t["register"] == "formal")
A2_INFORMAL = next(t for t in TASKS.values() if t["level"] == "A2" and t["register"] == "informal")


def edits(name, text, task=A2_INFORMAL):
    return EDITS[name](text, task)


def wrong_versions(name, text, task=A2_INFORMAL):
    """The text with each edit of one rule applied on its own."""
    return [text[: e.start] + e.wrong + text[e.end :] for e in edits(name, text, task)]


class Rules(unittest.TestCase):
    def test_verb_to_the_end_after_weil(self):
        self.assertEqual(wrong_versions("subclause", "Ich komme nicht, weil ich arbeiten muss."),
                         ["Ich komme nicht, weil ich muss arbeiten."])
        e = edits("subclause", "Ich komme nicht, weil ich arbeiten muss.")[0]
        self.assertEqual((e.correct, e.wrong, e.type), ("weil ich arbeiten muss", "weil ich muss arbeiten", "verb-position"))
        self.assertIn("weil", e.en)

    def test_subclause_with_a_noun_subject(self):
        self.assertEqual(wrong_versions("subclause", "Ich komme nicht, weil mein Zug Verspätung hat."),
                         ["Ich komme nicht, weil mein Zug hat Verspätung."])

    def test_no_subclause_edit_when_the_subject_is_unclear(self):
        self.assertEqual(edits("subclause", "Ich komme nicht, weil Ali Fieber hat."), [])

    def test_no_subclause_edit_when_two_clauses_are_joined(self):
        self.assertEqual(edits("subclause", "Ich bleibe, weil ich müde bin und schlafen will."), [])

    def test_verb_second_after_a_time_word(self):
        self.assertEqual(wrong_versions("inversion", "Heute habe ich Zeit. Am Samstag gehen wir ins Kino."),
                         ["Heute ich habe Zeit. Am Samstag gehen wir ins Kino.",
                          "Heute habe ich Zeit. Am Samstag wir gehen ins Kino."])

    def test_verb_second_after_longer_time_phrases_and_with_noun_subjects(self):
        self.assertEqual(wrong_versions("inversion", "Nächste Woche habe ich Urlaub."), ["Nächste Woche ich habe Urlaub."])
        self.assertEqual(wrong_versions("inversion", "Nach dem Kurs gehen wir essen."), ["Nach dem Kurs wir gehen essen."])
        self.assertEqual(wrong_versions("inversion", "Am Samstag hat mein Bruder Geburtstag."),
                         ["Am Samstag mein Bruder hat Geburtstag."])

    def test_infinitive_to_the_end_with_an_inverted_modal(self):
        self.assertEqual(wrong_versions("modal", "Leider kann ich am Samstag nicht kommen."),
                         ["Leider kann ich kommen am Samstag nicht."])
        self.assertEqual(wrong_versions("modal", "Ich muss meinen Termin um 10 Uhr absagen."),
                         ["Ich muss absagen meinen Termin um 10 Uhr."])

    def test_zu_hause_and_nach_hause(self):
        self.assertEqual(wrong_versions("hause", "Ich bin zu Hause und gehe dann nach Hause."),
                         ["Ich bin nach Hause und gehe dann nach Hause.", "Ich bin zu Hause und gehe dann zu Hause."])

    def test_am_im_um_for_time(self):
        self.assertEqual(wrong_versions("time", "Am Montag um 8 Uhr, im Juli."),
                         ["An Montag um 8 Uhr, im Juli.", "Am Montag am 8 Uhr, im Juli.", "Am Montag um 8 Uhr, in Juli."])

    def test_reflexive_pronoun(self):
        self.assertEqual(wrong_versions("reflexive", "Ich freue mich auf dich."), ["Ich freue auf dich."])

    def test_infinitive_to_the_end_with_a_modal(self):
        self.assertEqual(wrong_versions("modal", "Ich möchte dich zum Essen einladen."),
                         ["Ich möchte einladen dich zum Essen."])
        self.assertEqual(edits("modal", "Ich möchte mit meinen Kindern."), [])

    def test_dative_after_mit(self):
        self.assertEqual(wrong_versions("dative", "Ich fahre mit dem Zug zu Oma, mit der Familie."),
                         ["Ich fahre mit den Zug zu Oma, mit der Familie.",
                          "Ich fahre mit dem Zug zu Oma, mit die Familie."])

    def test_no_dative_edit_when_the_wrong_form_is_a_correct_plural(self):
        # bei meinen Nachbarn is correct German (at my neighbours'), so it cannot be the learner's error.
        self.assertEqual(edits("dative", "Ich bin bei meinem Nachbarn. Wir essen mit dem Kuchen."), [])
        self.assertEqual(wrong_versions("dative", "Ich wohne bei meinem Bruder."), ["Ich wohne bei meinen Bruder."])

    def test_accusative_einen(self):
        self.assertEqual(wrong_versions("accusative", "Ich habe einen Hund."), ["Ich habe ein Hund."])

    def test_perfect_with_sein(self):
        self.assertEqual(wrong_versions("perfect-aux", "Ich bin nach Berlin gefahren."), ["Ich habe nach Berlin gefahren."])
        self.assertEqual(wrong_versions("perfect-aux", "Ich weiß, dass er gekommen ist."), ["Ich weiß, dass er gekommen hat."])

    def test_irregular_participle(self):
        self.assertEqual(wrong_versions("participle", "Wir haben Pizza gegessen."), ["Wir haben Pizza geesst."])
        self.assertEqual(edits("participle", "Gegessen, getrunken, gelacht."), [])  # No Perfekt here.

    def test_verb_endings(self):
        self.assertEqual(wrong_versions("verb-form", "Ich habe Zeit, aber ich bin müde."),
                         ["Ich hat Zeit, aber ich bin müde.", "Ich habe Zeit, aber ich ist müde."])

    def test_capital_letters_for_nouns_but_not_sentence_starts_or_sie(self):
        self.assertEqual(wrong_versions("capitalisation", "Haben Sie morgen Zeit für einen Kaffee?"),
                         ["Haben Sie morgen zeit für einen Kaffee?", "Haben Sie morgen Zeit für einen kaffee?"])

    def test_spelling(self):
        self.assertEqual(wrong_versions("spelling", "Vielleicht am Wochenende."), ["Vieleicht am Wochenende.", "Vielleicht am Wochende."])

    def test_kein_not_nicht(self):
        self.assertEqual(wrong_versions("negation", "Ich habe keine Zeit."), ["Ich habe nicht Zeit."])

    def test_register_only_in_formal_tasks(self):
        text = "Ich danke Ihnen für Ihre Hilfe."
        self.assertEqual(wrong_versions("register", text, A2_FORMAL),
                         ["Ich danke dir für Ihre Hilfe.", "Ich danke Ihnen für deine Hilfe."])
        self.assertEqual(edits("register", text, A2_INFORMAL), [])

    def test_separable_verb(self):
        self.assertEqual(wrong_versions("separable", "Ich rufe dich morgen an."), ["Ich anrufe dich morgen."])

    def test_explanations_are_in_their_own_script(self):
        text = ("Heute habe ich keine Zeit, weil ich arbeiten muss. Ich möchte dich einladen. "
                "Ich bin nach Berlin gefahren und habe einen Hund gesehen. Ich rufe dich morgen an.")
        for name in EDITS:
            for e in edits(name, text):
                self.assertFalse(BENGALI.search(e.en), (name, e.en))
                self.assertTrue(BENGALI.search(e.bn), (name, e.bn))
                self.assertEqual(text[e.start : e.end], e.correct)


class Meaning(unittest.TestCase):
    """Meaning errors: one word swapped for a word learners confuse it with (kalt → heiß)."""

    def test_a_confusable_word_becomes_a_meaning_error(self):
        text = "In meiner Wohnung ist es sehr kalt."
        found = [e for e in augment.meaning_edits(text) if e.correct == "kalt"]
        self.assertEqual(len(found), 1)
        e = found[0]
        self.assertEqual((e.wrong, e.type, e.topic), ("heiß", "word-choice", "meaning"))
        self.assertEqual(text[e.start:e.end], "kalt")

    def test_morgen_only_when_it_means_tomorrow(self):
        text = "Guten Morgen! Heute Morgen war ich müde. Ich komme morgen."
        found = [e for e in augment.meaning_edits(text) if e.correct.lower() == "morgen"]
        self.assertEqual([text[e.start:e.end] for e in found], ["morgen"])
        self.assertEqual(found[0].start, text.rindex("morgen"))

    def test_ab_only_before_a_number(self):
        self.assertTrue(any(e.correct == "ab" for e in augment.meaning_edits("Ich bin ab 18 Uhr zu Hause.")))
        self.assertFalse(any(e.correct == "ab" for e in augment.meaning_edits("Ich habe ab Juli Urlaub.")))

    def test_a_capital_at_the_start_of_a_sentence_is_kept(self):
        found = [e for e in augment.meaning_edits("Nächste Woche fliege ich.") if e.correct == "Nächste"]
        self.assertEqual(found[0].wrong, "Letzte")

    def test_whole_words_only(self):
        self.assertFalse(any(e.correct == "gut" for e in augment.meaning_edits("Gute Besserung und alles Gute!")))

    def test_every_confusable_explanation_is_true_and_in_its_own_script(self):
        from explain_check import explanation_problems
        for c in augment.CONFUSABLES:
            word = c.correct
            text = f"Wir sind {word} 5 da."
            found = [e for e in augment.meaning_edits(text) if e.correct == word]
            self.assertEqual(len(found), 1, word)
            e = found[0]
            self.assertNotEqual(e.wrong.lower(), e.correct.lower())
            correction = {"original": e.wrong, "corrected": e.correct, "type": e.type, "severity": "meaning",
                          "explain": {"en": e.en, "bn": e.bn}}
            self.assertEqual(explanation_problems(correction), [], e.en)
            self.assertFalse(BENGALI.search(e.en), e.en)
            self.assertTrue(BENGALI.search(e.bn), e.bn)
            self.assertIn(e.wrong, e.en)
            self.assertIn(e.correct, e.en)

    def test_a_meaning_variant_passes_the_checker(self):
        src = next(s for s in sources() if augment.meaning_candidates(s))
        e = augment.meaning_candidates(src)[0]
        example = augment.make_meaning_variant(src, e, seed=0)
        fb = example["feedback"]
        self.assertEqual(check(example["task"], example["answer"], fb, SLUGS), [])
        self.assertEqual([(c["original"], c["corrected"], c["severity"]) for c in fb["corrections"]],
                         [(e.wrong, e.correct, "meaning")])
        self.assertEqual(fb["correctedText"], src["feedback"]["correctedText"])
        self.assertEqual(fb["scores"]["accuracy"]["score"], 1)
        self.assertLessEqual(fb["scores"]["vocabulary"]["score"], 2)
        self.assertIn("augment.py", example["review"]["notes"])

    def test_only_swaps_a_reader_can_see_are_wrong(self):
        """The task uses the word (krank), or the swap is odd anywhere (Geschenk → Gift); groß → klein
        in a flat ad is just another plausible statement, so it is not used."""
        for s in sources():
            task = " ".join([s["task"]["situation"]["de"]] + [p["de"] for p in s["task"]["points"]]).lower()
            for e in augment.meaning_candidates(s):
                self.assertTrue((e.correct, e.wrong) in augment.ALWAYS_ODD
                                or re.search(rf"(?<!\w){re.escape(e.correct.lower())}(?!\w)", task), (s["_name"], e))

    def test_a_task_point_that_uses_the_word_becomes_partly_done(self):
        for s in sources():
            hit = [i for i, p in enumerate(s["task"]["points"]) if s["feedback"]["points"][i] == "covered"
                   and any(re.search(rf"(?<!\w){re.escape(e.correct.lower())}(?!\w)", p["de"].lower())
                           for e in augment.meaning_candidates(s)[:1])]
            if hit:
                e = augment.meaning_candidates(s)[0]
                example = augment.make_meaning_variant(s, e, seed=1)
                self.assertEqual(example["feedback"]["points"][hit[0]], "partly")
                self.assertEqual(check(example["task"], example["answer"], example["feedback"], SLUGS), [])
                return
        self.fail("no source has a task point that uses a swappable word")

    def test_a_meaning_error_can_come_with_a_grammar_error(self):
        for s in sources():
            meaning = augment.meaning_candidates(s)
            grammar = [g for g in augment.candidate_edits(s) if meaning and (g.end <= meaning[0].start or g.start >= meaning[0].end)]
            if meaning and grammar:
                example = augment.make_meaning_variant(s, meaning[0], seed=2, extra=[grammar[0]])
                fb = example["feedback"]
                self.assertEqual(sorted(c["severity"] for c in fb["corrections"]), ["error", "meaning"])
                self.assertEqual(fb["scores"]["accuracy"]["score"], 1)
                self.assertEqual(check(example["task"], example["answer"], fb, SLUGS), [])
                return
        self.fail("no source has both")

    def test_words_the_praise_quotes_are_never_swapped(self):
        for s in list(sources())[:120]:
            praised = augment.source_english(s)
            for e in augment.meaning_candidates(s):
                self.assertIsNone(re.search(rf"(?<!\w){re.escape(e.correct)}(?!\w)", praised), (s["_name"], e.correct))


def first_source():
    return next(s for s in sources() if len(candidate_edits(s)) >= 3)


class Variants(unittest.TestCase):
    def test_a_variant_passes_the_checker(self):
        src = first_source()
        example = make_variant(src, candidate_edits(src)[:1], seed=0)
        fb = example["feedback"]
        self.assertEqual(check(example["task"], example["answer"], fb, SLUGS), [])
        self.assertEqual(fb["correctedText"], src["feedback"]["correctedText"])
        self.assertNotEqual(example["answer"], fb["correctedText"])
        self.assertEqual(fb["scores"]["accuracy"]["score"], 2)
        self.assertEqual(fb["points"], src["feedback"]["points"])

    def test_a_quote_that_is_found_earlier_inside_another_word_is_refused(self):
        src = {"task": A2_INFORMAL, "_name": "01",
               "feedback": {"correctedText": "Das bengalische Neujahr ist jedes Jahr im April."}}
        e = next(e for e in EDITS["capitalisation"](src["feedback"]["correctedText"], A2_INFORMAL) if e.correct == "Jahr")
        self.assertFalse(augment.quotes_land_where_put(src["feedback"]["correctedText"], [e]))
        ok = next(e for e in EDITS["capitalisation"](src["feedback"]["correctedText"], A2_INFORMAL) if e.correct == "April")
        self.assertTrue(augment.quotes_land_where_put(src["feedback"]["correctedText"], [ok]))

    def test_the_review_says_it_was_generated(self):
        src = first_source()
        example = make_variant(src, candidate_edits(src)[:1], seed=0)
        self.assertEqual(example["review"]["german"], "draft")
        self.assertIn("augment.py", example["review"]["notes"])

    def test_sources_are_training_tasks_without_meaning_errors(self):
        valid_tasks = {e["task"]["id"] for e in assign_splits([json.loads(p.read_text(encoding="utf-8"))
                                                               for p in example_paths()])["valid"]}
        for s in sources():
            self.assertNotIn(s["task"]["id"], valid_tasks)
            self.assertFalse(any(c["severity"] == "meaning" for c in s["feedback"]["corrections"]))
            self.assertTrue(re.fullmatch(r"\d\d", s["_name"]))

    def test_words_praised_in_the_source_are_never_broken(self):
        for s in list(sources())[:80]:
            praised = augment.source_english(s)
            for e in candidate_edits(s):
                for key in e.keys:
                    self.assertIsNone(re.search(rf"(?<!\w){re.escape(key)}(?!\w)", praised), (s["_name"], key))

    def test_keys_are_the_word_pairs_of_the_changed_span(self):
        e = edits("subclause", "Ich komme nicht, weil ich arbeiten muss.")[0]
        self.assertEqual(e.keys, ("weil ich", "ich arbeiten", "arbeiten muss"))
        self.assertEqual(edits("capitalisation", "Ich trinke gern Kaffee.")[0].keys, ("Kaffee",))


class Generated(unittest.TestCase):
    """The files augment.py wrote into data/ (run `python augment.py` first)."""

    @classmethod
    def setUpClass(cls):
        cls.paths = [p for p in example_paths() if augment.GENERATED.fullmatch(p.name)]

    def _train(self):
        import tempfile
        from build_dataset import build
        with tempfile.TemporaryDirectory() as out:
            build(example_paths(), Path(out))
            return [json.loads(line)["messages"][2]["content"]
                    for line in (Path(out) / "train.jsonl").read_text(encoding="utf-8").splitlines()]

    def _source_of(self, path):
        notes = json.loads(path.read_text(encoding="utf-8"))["review"]["notes"]
        return re.search(r"from (data/\S+?\.json)", notes).group(1)

    def test_the_training_file_has_at_least_2000_lines_and_a_fair_share_is_hand_written(self):
        from build_dataset import HAND_WEIGHT
        train = self._train()
        self.assertGreaterEqual(len(train), 2000)
        hand = sum(1 for p in example_paths() if not augment.GENERATED.fullmatch(p.name)
                   and json.loads(p.read_text(encoding="utf-8"))["task"]["id"] not in self._valid_tasks())
        self.assertGreaterEqual(HAND_WEIGHT * hand / len(train), 0.35)

    def _valid_tasks(self):
        examples = [json.loads(p.read_text(encoding="utf-8")) for p in example_paths()]
        return {e["task"]["id"] for e in assign_splits(examples)["valid"]}

    def test_meaning_errors_are_a_real_share_of_the_training_lines(self):
        train = self._train()
        meaning = sum(1 for t in train if any(c["severity"] == "meaning" for c in json.loads(t)["corrections"]))
        self.assertGreaterEqual(meaning / len(train), 0.12)

    def test_no_source_text_is_used_too_often(self):
        grammar, meaning = {}, {}
        for p in self.paths:
            fb = json.loads(p.read_text(encoding="utf-8"))["feedback"]
            bucket = meaning if any(c["severity"] == "meaning" for c in fb["corrections"]) else grammar
            src = self._source_of(p)
            bucket[src] = bucket.get(src, 0) + 1
        self.assertLessEqual(max(grammar.values()), augment.MAX_GRAMMAR_PER_SOURCE)
        self.assertLessEqual(max(meaning.values()), augment.MAX_MEANING_PER_SOURCE)
        self.assertGreaterEqual(len(meaning), 75)  # Only swaps a reader can see are wrong (meaning_candidates).

    def test_every_generated_file_passes_the_checker(self):
        for p in self.paths:
            self.assertEqual(check_file(p, SLUGS, TASKS), [], p)

    def test_validation_tasks_get_no_generated_examples(self):
        examples = [json.loads(p.read_text(encoding="utf-8")) for p in self.paths]
        self.assertEqual(assign_splits(examples)["valid"], [])

    def test_generation_is_the_same_every_time(self):
        planned = {path: example for path, example in augment.plan()}
        on_disk = {p: json.loads(p.read_text(encoding="utf-8")) for p in self.paths}
        self.assertEqual(set(planned), set(on_disk))
        for path in list(planned)[:200]:
            self.assertEqual(planned[path], on_disk[path], path)

    def test_no_generated_answer_repeats_another_example(self):
        # A copy of a hand-written answer with other corrections would teach two answers to one text.
        from check_feedback import normalise
        seen = {}
        for p in example_paths():
            e = json.loads(p.read_text(encoding="utf-8"))
            key = (e["task"]["id"], normalise(e["answer"]))
            self.assertFalse(key in seen, f"{p} repeats {seen.get(key)}")
            seen[key] = p

    def test_the_rules_are_spread_out(self):
        types = [c["type"] for p in self.paths for c in json.loads(p.read_text(encoding="utf-8"))["feedback"]["corrections"]]
        counts = {t: types.count(t) for t in set(types)}
        self.assertGreaterEqual(len(counts), 8)
        self.assertLess(max(counts.values()), 0.35 * len(types))


if __name__ == "__main__":
    unittest.main()
