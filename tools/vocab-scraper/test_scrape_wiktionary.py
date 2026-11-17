"""Unit tests for the Wiktionary parser (no network). Run: python3 -m unittest -v"""

import unittest

from scrape_wiktionary import parse_entry, verb_forms

NOUN_PAGE = """{{Siehe auch|[[haus]]}}
== Haus ({{Sprache|Deutsch}}) ==
=== {{Wortart|Substantiv|Deutsch}}, {{n}} ===

{{Deutsch Substantiv Übersicht
|Genus=n
|Nominativ Singular=Haus
|Nominativ Plural=Häuser
}}

{{Beispiele}}
:[1] „Ein langes Zitat.“<ref>Quelle</ref>
:[1] Das ''Haus'' ist [[groß]].

{{Ü-Tabelle|1|G=Gebäude|Ü-Liste=
*{{bn}}: {{Üt|bn|বাড়ি|bari}}
*{{en}}: {{Ü|en|house}}, {{Ü|en|building}}
}}
{{Ü-Tabelle|2|G=Familie|Ü-Liste=
*{{en}}: {{Ü|en|family}}
}}

== Haus ({{Sprache|Englisch}}) ==
=== {{Wortart|Substantiv|Englisch}} ===
"""

PLURAL_ONLY_PAGE = """== Eltern ({{Sprache|Deutsch}}) ==
=== {{Wortart|Substantiv|Deutsch}} ===
{{Deutsch Substantiv Übersicht
|Genus=0
|Nominativ Singular=—
|Nominativ Plural=Eltern
}}
{{Ü-Tabelle|1|G=Vater und Mutter|Ü-Liste=
*{{en}}: {{Ü|en|parents}}
}}
"""


class NounTests(unittest.TestCase):
    def test_reads_article_plural_translations_and_example(self):
        entry, problem = parse_entry("Haus", "noun", "Wohnen", "A1", NOUN_PAGE)

        self.assertEqual(problem, "")
        self.assertEqual(entry["article"], "das")
        self.assertEqual(entry["plural"], "Häuser")
        self.assertEqual(entry["meanings"], {"bn": "বাড়ি", "en": "house, building"})
        self.assertEqual(entry["examples"], [{"de": "Das Haus ist groß."}])
        self.assertEqual(entry["source"]["license"], "CC BY-SA 4.0")

    def test_plural_only_noun(self):
        entry, _ = parse_entry("Eltern", "noun", "Familie", "A1", PLURAL_ONLY_PAGE)

        self.assertEqual(entry["article"], "die")
        self.assertIsNone(entry["plural"])
        self.assertTrue(entry["pluralOnly"])
        self.assertNotIn("bn", entry["meanings"])

    def test_missing_word_class_is_reported(self):
        entry, problem = parse_entry("Haus", "verb", "Wohnen", "A1", NOUN_PAGE)

        self.assertIsNone(entry)
        self.assertIn("no German verb section", problem)


class VerbTests(unittest.TestCase):
    def forms(self, word, ich, du, er, prat, part, aux="haben"):
        return verb_forms(
            word,
            {
                "Präsens_ich": ich,
                "Präsens_du": du,
                "Präsens_er, sie, es": er,
                "Präteritum_ich": prat,
                "Partizip II": part,
                "Hilfsverb": aux,
            },
        )

    def test_separable_verb(self):
        v = self.forms("aufstehen", "stehe auf", "stehst auf", "steht auf", "stand auf", "aufgestanden", "sein")

        self.assertEqual(v["separablePrefix"], "auf")
        self.assertEqual(v["auxiliary"], "sein")
        self.assertEqual(v["praesens"]["wir"], "stehen auf")
        self.assertEqual(v["praesens"]["ihr"], "steht auf")

    def test_ihr_form_rules(self):
        self.assertEqual(self.forms("arbeiten", "arbeite", "arbeitest", "arbeitet", "arbeitete", "gearbeitet")["praesens"]["ihr"], "arbeitet")
        self.assertEqual(self.forms("öffnen", "öffne", "öffnest", "öffnet", "öffnete", "geöffnet")["praesens"]["ihr"], "öffnet")
        self.assertEqual(self.forms("lernen", "lerne", "lernst", "lernt", "lernte", "gelernt")["praesens"]["ihr"], "lernt")
        self.assertEqual(self.forms("essen", "esse", "isst", "isst", "aß", "gegessen")["praesens"]["ihr"], "esst")
        self.assertEqual(self.forms("sein", "bin", "bist", "ist", "war", "gewesen", "sein")["praesens"]["ihr"], "seid")

    def test_reflexive_separable_verb(self):
        v = verb_forms(
            "anziehen",
            {
                "Präsens_ich": "ziehe an",
                "Präsens_du": "ziehst an",
                "Präsens_er, sie, es": "zieht an",
                "Präteritum_ich": "zog an",
                "Partizip II": "angezogen",
                "Hilfsverb": "haben",
            },
            reflexive=True,
        )

        self.assertTrue(v["reflexive"])
        self.assertEqual(v["praesens"]["ich"], "ziehe mich an")
        self.assertEqual(v["praesens"]["ihr"], "zieht euch an")
        self.assertEqual(v["praesens"]["sie"], "ziehen sich an")

    def test_incomplete_template_returns_none(self):
        self.assertIsNone(verb_forms("gehen", {"Präsens_ich": "gehe"}))


if __name__ == "__main__":
    unittest.main()
