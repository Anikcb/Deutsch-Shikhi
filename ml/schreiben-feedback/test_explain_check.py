"""Tests for the explanation checks. Run: python3 -m unittest -v

Kaggle run 2 often explained a correction with a rule that is false or does not fit the quote
("Kind is masculine", "in always takes the dative", "freuen is separable: the prefix mich").
explain_check.py catches the claims a program can verify. Each test below is either a bad
explanation taken from the run-2 outputs (must be flagged) or a phrasing the reference data uses
(must pass), so the checks stay strict without rejecting good feedback.
"""

import json
import unittest

from check_feedback import example_paths
from explain_check import explanation_problems


def fix(original, corrected, en, type_="word-choice"):
    return {"original": original, "corrected": corrected, "type": type_, "severity": "error",
            "explain": {"en": en, "bn": "ব্যাখ্যা।"}}


def codes(c):
    return sorted({p.code for p in explanation_problems(c)})


class TestAfterSubordinator(unittest.TestCase):
    def test_a_named_conjunction_must_be_in_the_quote(self):
        c = fix("er nicht kommt", "er kommt nicht",
                "After weil, dass, ob and wenn the conjugated verb goes to the end of the clause: er kommt nicht.")
        self.assertEqual(codes(c), ["explain-after"])

    def test_verb_second_starters_never_send_the_verb_to_the_end(self):
        for start in ("kein", "Am Abend", "deshalb"):
            c = fix("die Heizung funktioniert kein", "die Heizung funktioniert nicht",
                    f"After {start} the verb goes to the end of the sentence: die Heizung funktioniert nicht.")
            self.assertEqual(codes(c), ["explain-after"], start)

    def test_after_weil_the_verb_never_comes_second(self):
        c = fix("weil ich muss arbeiten", "weil ich arbeiten muss", "After weil the verb comes second.")
        self.assertEqual(codes(c), ["explain-after"])

    def test_reference_phrasings_pass(self):
        for original, corrected, en in [
            ("weil ich muss arbeiten", "weil ich arbeiten muss", "After weil the conjugated verb (muss) goes to the very end."),
            ("Wenn du brauchst etwas", "Wenn du etwas brauchst", "wenn works like weil and dass: the verb goes to the end."),
            ("wann beginnt der Kurs?", "wann der Kurs beginnt?",
             "After Können Sie mir sagen, the question becomes a side clause: the verb goes to the end."),
            ("aber er nicht kommt", "aber er kommt nicht",
             "aber does not change the word order (it is not like weil): the verb stays in second place."),
            ("Seit sieben Tagen es funktioniert", "Seit sieben Tagen funktioniert es",
             "After Seit sieben Tagen the verb comes second."),
        ]:
            self.assertEqual(codes(fix(original, corrected, en)), [], en)


class TestPrepositions(unittest.TestCase):
    def test_a_two_way_preposition_never_always_takes_one_case(self):
        c = fix("in ein Restaurant", "in einem Restaurant", "in always takes the dative: in einem Restaurant.")
        self.assertEqual(codes(c), ["explain-preposition"])

    def test_the_named_preposition_must_be_in_the_quote(self):
        c = fix("am Hauptbahnhof", "im Hauptbahnhof",
                "mit, bei, von, aus, nach and seit take the dative: im Hauptbahnhof (in the main station).")
        self.assertEqual(codes(c), ["explain-preposition"])

    def test_the_case_must_be_right(self):
        c = fix("für dir", "für dich", "für always takes the dative: für dich.")
        self.assertEqual(codes(c), ["explain-preposition"])

    def test_short_forms_count_as_the_preposition(self):
        c = fix("von der Turm", "vom Turm", "von always takes the dative: vom Turm.")
        self.assertEqual(codes(c), [])

    def test_reference_phrasings_pass(self):
        for original, corrected, en in [
            ("mit die Wäsche", "mit der Wäsche", "mit always takes the dative. Wäsche is feminine, so die becomes der: mit der Wäsche."),
            ("in mein Wohnung", "in meiner Wohnung", "in for a place (where?) takes the Dativ, and Wohnung is feminine: in meiner Wohnung."),
            ("an der Kurs", "am Kurs", "teilnehmen an takes the dative. Kurs is masculine, so an dem Kurs, shortened to am Kurs."),
            ("Angst vor die Prüfung", "Angst vor der Prüfung", "Angst haben vor takes the dative: vor der Prüfung."),
            ("dich helfen", "dir helfen", "helfen always takes the Dativ: ich helfe dir."),
            ("für dir", "für dich", "für always takes the accusative: für dich, not für dir."),
            ("und mich", "und mir", "mit always takes the dative, so the pronoun is mir, not mich: mit Anna und mir."),
        ]:
            self.assertEqual(codes(fix(original, corrected, en)), [], en)


class TestBecomes(unittest.TestCase):
    def test_a_word_never_becomes_itself(self):
        c = fix("einen Kurs", "einen Kurs", "Kurs is masculine, and in the accusative ein becomes ein: einen Kurs.")
        self.assertIn("explain-same", codes(c))
        c = fix("Wir habt", "Wir haben", "With wir, haben becomes haben: Wir haben.")
        self.assertEqual(codes(c), ["explain-same"])

    def test_ein_only_becomes_a_case_form_of_ein(self):
        c = fix("ein Kind", "kein Kind", "Kind is masculine, and in the accusative ein becomes kein: kein Kind.")
        self.assertIn("explain-ein", codes(c))

    def test_reference_phrasings_pass(self):
        for en in ("Termin is masculine, and in the accusative ein becomes einen: einen Termin.",
                   "With ich, haben becomes habe: ich habe.",
                   "German forms the comparative with -er, not with mehr: hoch becomes höher."):
            self.assertEqual(codes(fix("ein Termin", "einen Termin", en)), [], en)


class TestGender(unittest.TestCase):
    def test_a_known_noun_with_the_wrong_gender_is_flagged(self):
        c = fix("ein Kind", "einen Kind", "Kind is masculine, and in the accusative ein becomes einen: einen Kind.")
        self.assertEqual(codes(c), ["explain-gender"])

    def test_compounds_take_the_gender_of_their_last_part(self):
        c = fix("ein Ersatzschlüssel", "einen Ersatzschlüssel",
                "Ersatzschlüssel is masculine, and in the accusative ein becomes einen: einen Ersatzschlüssel.")
        self.assertEqual(codes(c), [])
        c = fix("die Kindergarten", "den Kindergarten", "Kindergarten is feminine: die Kindergarten.")
        self.assertEqual(codes(c), ["explain-gender"])

    def test_only_nouns_have_a_gender(self):
        c = fix("ein teuer", "einen teuren", "teuer is masculine, and in the accusative ein becomes einen: einen teuren.")
        self.assertEqual(codes(c), ["explain-gender"])

    def test_einen_is_only_for_masculine_nouns(self):
        c = fix("eine Stunde Pause", "einen Stunden",
                "Pause is feminine, and in the accusative ein becomes einen: einen Stunden.")
        self.assertEqual(codes(c), ["explain-gender"])

    def test_unknown_nouns_and_suffix_rules(self):
        self.assertEqual(codes(fix("der Heizung", "die Heizung", "Heizung is feminine: die Heizung.")), [])
        self.assertEqual(codes(fix("die Wohnung", "das Wohnung", "Wohnung is neuter: das Wohnung.")), ["explain-gender"])
        self.assertEqual(codes(fix("die Zorbel", "der Zorbel", "Zorbel is masculine: der Zorbel.")), [])

    def test_reference_phrasings_pass(self):
        for en in ("Taxi is neuter (das Taxi), so the article is ein, not eine.",
                   "Schwester is feminine (die Schwester), so my is meine.",
                   "Kindergarten is masculine (der Kindergarten); going there takes the Akkusativ: in den Kindergarten.",
                   "Heizung is feminine: die Heizung. Words ending in -ung are always feminine."):
            self.assertEqual(codes(fix("x", "y", en)), [], en)


class TestSeparable(unittest.TestCase):
    def test_the_prefix_must_be_a_real_prefix(self):
        c = fix("ich freue sehr", "ich freue mich sehr",
                "freuen is separable: in a main clause the prefix mich goes to the end: ich freue mich sehr.")
        self.assertEqual(codes(c), ["explain-separable"])

    def test_the_prefix_must_be_in_the_fix(self):
        c = fix("Ich aufstehe", "Ich stehe auf",
                "This is a separable verb: in a main clause the prefix an goes to the end: stehe auf.")
        self.assertEqual(codes(c), ["explain-separable"])

    def test_reference_phrasings_pass(self):
        for original, corrected, en in [
            ("Ich mitbringe", "Ich bringe mit", "This is a separable verb: in a main clause the prefix mit goes to the end: bringe mit."),
            ("Ich aufstehe", "Ich stehe auf", "aufstehen is a separable verb: stehe goes in second place and auf goes to the end."),
            ("Dann ich frühstücke", "Dann frühstücke ich", "After Dann comes the verb, then the subject. frühstücken is not separable."),
        ]:
            self.assertEqual(codes(fix(original, corrected, en)), [], en)


class TestModal(unittest.TestCase):
    def test_the_modal_must_be_a_modal(self):
        c = fix("koche für dir Biryani", "koche dir für Biryani",
                "With a modal verb like koche, the infinitive für goes to the end: koche dir für Biryani.")
        self.assertEqual(codes(c), ["explain-modal"])

    def test_reference_phrasings_pass(self):
        for en in ("With a modal verb like kann, the infinitive kommen goes to the end: kann ich nicht kommen.",
                   "With kann, the infinitive goes to the end: Ich kann … arbeiten.",
                   "With möchte, the second verb (the infinitive absagen) goes to the end of the sentence."):
            self.assertEqual(codes(fix("ich kann kommen nicht", "ich kann nicht kommen absagen arbeiten", en)), [], en)


class TestPerfektWithSein(unittest.TestCase):
    def test_reflexive_verbs_never_take_sein(self):
        c = fix("habe mich sehr gelangweilt", "bin mich sehr gelangweilt",
                "verlängern is a verb of movement (going on and on), so its Perfekt is formed with sein: bin mich gelangweilt.")
        self.assertEqual(codes(c), ["explain-sein"])

    def test_reference_phrasing_passes(self):
        c = fix("hat nicht gekommen", "ist nicht gekommen", "kommen takes sein in the Perfekt: er ist nicht gekommen.")
        self.assertEqual(codes(c), [])


class TestCapitalisation(unittest.TestCase):
    def test_a_capitalisation_fix_only_changes_capitals(self):
        c = fix("in mein Wohnung", "in meiner Wohnung",
                "In German, nouns and names always start with a capital letter: meiner.", "capitalisation")
        self.assertEqual(codes(c), ["type-capitalisation"])

    def test_a_real_capitalisation_fix_passes(self):
        c = fix("heizung", "Heizung", "In German, nouns and names always start with a capital letter: Heizung.",
                "capitalisation")
        self.assertEqual(codes(c), [])


class TestRegister(unittest.TestCase):
    def test_use_sie_needs_a_sie_form_in_the_fix(self):
        c = fix("für deine", "für dich", "You don't know Tom very well, so use Sie: für dich.", "register")
        self.assertEqual(codes(c), ["explain-register"])

    def test_use_du_needs_a_du_form_in_the_fix(self):
        c = fix("Können Sie", "Können Sie", "Lena is a friend, so use du: Können Sie.", "register")
        self.assertIn("explain-register", codes(c))

    def test_reference_phrasings_pass(self):
        for original, corrected, en in [
            ("Kannst du", "Können Sie", "Use Sie with your landlord: Können Sie heute kommen?"),
            ("Können Sie", "Kannst du", "With a friend use du; the verb then has the du form: kannst."),
            ("Schickt mir", "Schicken Sie mir", "Use Sie with a company: Schicken Sie mir bitte …"),
            ("Tschüss", "Mit freundlichen Grüßen", "Tschüss is only for friends. In a message with Sie, use Mit freundlichen Grüßen."),
        ]:
            self.assertEqual(codes(fix(original, corrected, en, "register")), [], en)


class TestReflexivePronoun(unittest.TestCase):
    def test_the_named_pronoun_must_be_reflexive(self):
        c = fix("entschuldige", "entschuldige Sie", "This verb is reflexive: it needs the pronoun Sie: entschuldige Sie.", "pronoun")
        self.assertEqual(codes(c), ["explain-reflexive"])

    def test_a_reflexive_pronoun_passes(self):
        c = fix("entschuldige", "entschuldige mich", "This verb is reflexive: it needs the pronoun mich: entschuldige mich.", "pronoun")
        self.assertEqual(codes(c), [])


class TestSpelling(unittest.TestCase):
    def test_a_spelling_fix_keeps_the_word(self):
        c = fix("gutter", "besser", "The spelling is besser (besser sounds like besser).", "spelling")
        self.assertEqual(codes(c), ["type-spelling"])

    def test_real_spelling_fixes_pass(self):
        for original, corrected in [("klien", "klein"), ("Offnungszeiten", "Öffnungszeiten"), ("täuschen", "tauschen"),
                                    ("Famile", "Familie")]:
            self.assertEqual(codes(fix(original, corrected, "Spelling.", "spelling")), [], original)


class TestNotAConjunction(unittest.TestCase):
    def test_gibt_es_does_not_send_the_verb_to_the_end(self):
        c = fix("Abends möglich?", "Gibt es auch Abends einen Kurs?",
                "After Gibt es there is a verb at the end: Gibt es auch Abends einen Kurs?")
        self.assertEqual(codes(c), ["explain-after"])


class TestNoCrash(unittest.TestCase):
    def test_malformed_corrections_give_no_problems(self):
        for c in ({}, {"original": 3}, {"original": "a", "corrected": "b", "explain": None},
                  {"original": "a", "corrected": "b", "explain": {"en": 5}}):
            self.assertEqual(explanation_problems(c), [])


class TestTrainingData(unittest.TestCase):
    def test_every_example_passes(self):
        bad = []
        for path in example_paths():
            data = json.loads(path.read_text(encoding="utf-8"))
            for i, c in enumerate(data["feedback"]["corrections"]):
                for p in explanation_problems(c):
                    bad.append(f"{path.relative_to(path.parents[2])} #{i}: {p}")
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
