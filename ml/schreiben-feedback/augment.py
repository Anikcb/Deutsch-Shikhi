"""Generates more training examples by putting typical learner errors into correct texts.

    python augment.py            # rewrites every generated file in data/, then prints counts

The hand-written examples (data/<task>/NN.json) stay the core. For each one from a training task
that has no meaning error, its correctedText is error-free German that fits the task. This script
puts one to three typical errors back into that text by rule (the ones Bengali-speaking learners
make: verb position, the dative, einen, Perfekt with sein, irregular participles, verb endings,
capital letters, spelling, kein/nicht, Sie/du, separable verbs) and writes feedback whose
explanations come from checked templates, so the grammar rule is always stated correctly
(explain_check.py checks them too).

  * Points, task, coherence and vocabulary are the source's (the errors change none of them).
  * Accuracy is 2: at most one error per 8 words, and the meaning stays clear.
  * Meaning errors: one word swapped for a confusable one (CONFUSABLES), only where a reader can
    see it is wrong (meaning_candidates). Accuracy is 1, vocabulary at most 2, and a task point
    that uses the word becomes partly done.
  * At most MAX_GRAMMAR_PER_SOURCE grammar and MAX_MEANING_PER_SOURCE meaning variants per source.
  * Words the source's praise or reasons quote are never broken, so the praise stays true.
  * Tasks in the validation split are never used: validation stays hand-written.
  * Generated files are data/<task>/NN<letter>.json; the same input always gives the same output.
"""

from __future__ import annotations

import hashlib
import json
import random
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

from build_dataset import _goes_to_valid
from check_feedback import (
    LEVELS,
    check,
    example_paths,
    load_grammar_slugs,
    load_tasks,
    normalise,
    task_mismatch,
    task_score,
    word_count,
)

HERE = Path(__file__).parent
DATA = HERE / "data"
SOURCE = re.compile(r"\d\d\.json")
GENERATED = re.compile(r"\d\d[a-z]\.json")
# Variants per hand-written source. Run 2 used up to 26 per source, so a few texts were learnt by heart
# and the hand-written examples were only a fifth of the training data; with these caps and HAND_WEIGHT in
# build_dataset.py they are more than a third of the training lines.
MAX_GRAMMAR_PER_SOURCE = 4
MAX_MEANING_PER_SOURCE = 3
MAX_ERRORS = 3

NOM_PRONOUNS = {"ich", "du", "er", "sie", "es", "wir", "ihr", "man", "Ich", "Du", "Er", "Sie", "Es", "Wir", "Ihr", "Man"}
JOINERS = {"und", "oder", "aber", "sondern", "denn", "weil", "dass", "ob", "wenn", "zu", "als", "wie"}
MODALS = {"kann", "kannst", "können", "könnt", "muss", "musst", "müssen", "müsst", "möchte", "möchtest", "möchten",
          "möchtet", "will", "willst", "wollen", "wollt", "soll", "sollst", "sollen", "sollt", "darf", "darfst", "dürfen"}
AUX = {"habe", "hast", "hat", "haben", "habt", "bin", "bist", "ist", "sind", "seid", "werde", "wirst", "wird", "werden"}
NOT_INFINITIVE = {"einen", "keinen", "meinen", "deinen", "seinen", "ihren", "unseren", "euren", "diesen", "allen",
                  "ihnen", "guten", "neuen", "großen", "kleinen", "anderen", "vielen", "zusammen", "morgen", "oben",
                  "unten", "eben", "gestern", "lieben", "schönen", "netten", "beiden", "wochen", "jeden", "nächsten"}
SIE_FORMS = {"Sie", "Ihnen", "Ihr", "Ihre", "Ihren", "Ihrem", "Ihrer", "Ihres"}
WORD = r"[A-Za-zÄÖÜäöüß]+"


@dataclass(frozen=True)
class Edit:
    start: int          # Span in the correct text.
    end: int
    correct: str        # text[start:end]
    wrong: str          # What the learner writes instead.
    type: str           # Correction type (RUBRIC.md).
    en: str
    bn: str
    topic: str          # Key into TOPICS.
    practice: dict = field(default_factory=dict, compare=False, hash=False)  # level -> lesson slug

    @property
    def keys(self) -> tuple:
        """What this edit breaks: the word pairs of the correct span, or its one word.
        A source whose praise or reasons quote one of these is never given this edit."""
        words = self.correct.split()
        return tuple(f"{a} {b}" for a, b in zip(words, words[1:])) or tuple(words)


# Topic names for the accuracy reason and the summary.
TOPICS = {
    "subclause": ("the verb at the end after weil, dass, ob and wenn", "weil, dass, ob আর wenn-এর পরে ক্রিয়া শেষে বসানো"),
    "inversion": ("the verb in second place", "ক্রিয়া দ্বিতীয় স্থানে রাখা"),
    "modal": ("the infinitive at the end with modal verbs", "মোডাল ক্রিয়ার সাথে ইনফিনিটিভ শেষে বসানো"),
    "dative": ("the dative after mit, bei, von, aus, nach and seit", "mit, bei, von, aus, nach আর seit-এর পরে ডেটিভ"),
    "accusative": ("the accusative (einen)", "অ্যাকুজেটিভ (einen)"),
    "perfect-aux": ("the Perfekt with sein", "sein দিয়ে Perfekt"),
    "participle": ("irregular participles", "অনিয়মিত পার্টিসিপল"),
    "verb-form": ("verb endings", "ক্রিয়ার শেষাংশ"),
    "capitalisation": ("capital letters for nouns", "বিশেষ্যের বড় হাতের অক্ষর"),
    "spelling": ("spelling", "বানান"),
    "negation": ("kein instead of nicht before nouns", "বিশেষ্যের আগে nicht-এর বদলে kein"),
    "register": ("staying with Sie in formal texts", "আনুষ্ঠানিক লেখায় Sie বজায় রাখা"),
    "separable": ("separable verbs", "বিভাজ্য ক্রিয়া"),
    "hause": ("zu Hause and nach Hause", "zu Hause আর nach Hause"),
    "time": ("am, im and um with times", "সময়ের সাথে am, im আর um"),
    "reflexive": ("reflexive verbs", "আত্মবাচক ক্রিয়া"),
    "meaning": ("the meaning of words", "শব্দের অর্থ"),
}


def _clauses(text: str):
    """(start, words, word starts) for each stretch between punctuation or line breaks."""
    for m in re.finditer(r"[^,.!?:;\n]+", text):
        words = [(w.start() + m.start(), w.group()) for w in re.finditer(r"\S+", m.group())]
        if words:
            yield m.start(), [w for _, w in words], [s for s, _ in words]


def _span(starts: list[int], words: list[str], i: int, j: int) -> tuple[int, int]:
    """Text span from word i to word j (inclusive)."""
    return starts[i], starts[j] + len(words[j])


def _is_word(w: str) -> bool:
    return re.fullmatch(WORD, w) is not None


def _sentence_start(text: str, pos: int) -> bool:
    before = text[:pos].rstrip(" ")
    return before == "" or before[-1] in ".!?\n"


# ---------------------------------------------------------------- the rules

DETERMINERS = {"der", "die", "das", "den", "dem", "ein", "eine", "einen", "mein", "meine", "meinen", "dein", "deine",
               "sein", "seine", "ihr", "ihre", "unser", "unsere", "euer", "eure", "Ihr", "Ihre", "dieser", "diese", "dieses"}


def _subject(words: list[str], i: int) -> int:
    """How many words from i form a clear subject: a pronoun (1) or determiner + noun (2); 0 if unclear."""
    if i < len(words) and words[i] in NOM_PRONOUNS:
        return 1
    if i + 1 < len(words) and words[i] in DETERMINERS and words[i + 1][:1].isupper() and _is_word(words[i + 1]):
        return 2
    return 0


def subclause(text: str, task: dict) -> list[Edit]:
    """weil ich arbeiten muss → weil ich muss arbeiten; weil mein Zug Verspätung hat → weil mein Zug hat Verspätung."""
    out = []
    for _, words, starts in _clauses(text):
        for i, w in enumerate(words):
            conj = w.lower()
            if conj not in {"weil", "dass", "ob", "wenn"}:
                continue
            n = _subject(words, i + 1)
            body = words[i:]
            if (not n or not 3 + n <= len(body) <= 9 or any(x in JOINERS for x in body[1:])
                    or not all(_is_word(x) for x in body)):
                break
            verb = body[-1]
            if not verb.islower() or verb in DETERMINERS:
                break
            wrong_words = body[: 1 + n] + [verb] + body[1 + n : -1]
            s, e = _span(starts, words, i, len(words) - 1)
            correct = text[s:e]
            out.append(Edit(s, e, correct, " ".join(wrong_words), "verb-position",
                            f"After {conj} the conjugated verb goes to the end of the clause: {correct}.",
                            f"{conj}-এর পরে রূপান্তরিত ক্রিয়া বাক্যাংশের একদম শেষে যায়: {correct}।",
                            "subclause", {"A1": "word-order-and-questions", "A2": "weil-and-dass"}))
            break
    return out


SINGLE_STARTERS = {"Heute", "Morgen", "Dann", "Danach", "Leider", "Deshalb", "Jetzt", "Abends", "Morgens", "Später",
                   "Zuerst", "Hier", "Dort", "Vielleicht", "Natürlich", "Außerdem", "Trotzdem", "Gestern", "Bald",
                   "Nachmittags", "Mittags", "Samstags", "Sonntags", "Montags", "Dafür", "Darum", "Sonst", "Hoffentlich",
                   "Endlich", "Manchmal", "Oft", "Immer", "Meistens", "Übermorgen"}
TWO_STARTERS = {"Am", "Im", "Ab", "Seit", "Bis", "Zum", "Nächste", "Nächsten", "Nächstes", "Letzte", "Letzten",
                "Letztes", "Diese", "Dieses", "Diesen", "Jeden", "Jede", "Heute", "Morgen", "Gestern", "Zum"}
THREE_STARTERS = {"Nach", "Vor", "Seit", "In", "An", "Um", "Ab", "Bei", "Mit", "Während"}


def _adverbial(words: list[str]) -> int:
    """Length of a time or place phrase at the start of a sentence, or 0."""
    if (len(words) > 3 and words[0] in THREE_STARTERS and (words[1] in DETERMINERS | {"dem", "der"} or words[1].isdigit())
            and words[2][:1].isupper()):
        return 3
    if len(words) > 2 and words[0] in TWO_STARTERS and words[1][:1].isupper() and _is_word(words[1]):
        return 2
    if words[0] in SINGLE_STARTERS:
        return 1
    return 0


def inversion(text: str, task: dict) -> list[Edit]:
    """Heute habe ich Zeit → Heute ich habe Zeit."""
    out = []
    for cstart, words, starts in _clauses(text):
        if not _sentence_start(text, cstart):
            continue
        n = _adverbial(words)
        if not n or len(words) < n + 2:
            continue
        verb = words[n]
        k = _subject(words, n + 1)
        if not (k and _is_word(verb) and verb.islower() and verb not in NOM_PRONOUNS | DETERMINERS | {"nicht"}):
            continue
        adverb = " ".join(words[:n])
        subject = " ".join(words[n + 1 : n + 1 + k])
        s, e = _span(starts, words, 0, n + k)
        correct = text[s:e]
        out.append(Edit(s, e, correct, f"{adverb} {subject} {verb}", "verb-position",
                        f"In a main clause the conjugated verb comes second. After {adverb} comes the verb, "
                        f"then the subject: {correct}.",
                        f"মূল বাক্যে রূপান্তরিত ক্রিয়া দ্বিতীয় স্থানে বসে। {adverb}-এর পরে আগে ক্রিয়া, তারপর কর্তা: {correct}।",
                        "inversion", {"A1": "word-order-and-questions"}))
    return out


def modal(text: str, task: dict) -> list[Edit]:
    """Ich möchte dich einladen → Ich möchte einladen dich; Leider kann ich nicht kommen → Leider kann ich kommen nicht."""
    out = []
    for _, words, starts in _clauses(text):
        for i in range(len(words) - 2):
            if words[i] not in MODALS:
                continue
            if i >= 1 and words[i - 1] in NOM_PRONOUNS:
                head = [words[i]]                     # ich kann …
            elif words[i + 1] in NOM_PRONOUNS and i >= 1:
                head = [words[i], words[i + 1]]       # Leider kann ich …
            else:
                break
            rest = words[i + len(head) :]
            if len(rest) < 2:
                break
            inf = rest[-1]
            if (len(rest) > 9 or any(x in JOINERS or x in MODALS or x in AUX for x in rest)
                    or not all(_is_word(x) or x.isdigit() for x in rest) or not inf.islower()
                    or not (inf.endswith("en") or inf in {"sein", "tun"}) or inf in NOT_INFINITIVE):
                break
            s, e = _span(starts, words, i, len(words) - 1)
            correct = text[s:e]
            out.append(Edit(s, e, correct, " ".join(head + [inf] + rest[:-1]), "verb-position",
                            f"With a modal verb like {words[i]}, the infinitive {inf} goes to the end: {correct}.",
                            f"{words[i]}-এর মতো মোডাল ক্রিয়ার সাথে ইনফিনিটিভ {inf} একদম শেষে যায়: {correct}।",
                            "modal", {"A1": "modal-verbs"}))
            break
    return out


DATIVE_WRONG = {"dem": "den", "der": "die", "einem": "einen", "einer": "eine", "meinem": "meinen", "meiner": "meine",
                "deinem": "deinen", "deiner": "deine", "unserem": "unseren", "unserer": "unsere", "Ihrem": "Ihren",
                "Ihrer": "Ihre", "seinem": "seinen", "seiner": "seine", "ihrem": "ihren", "ihrer": "ihre"}


def dative(text: str, task: dict) -> list[Edit]:
    """mit der Familie → mit die Familie."""
    out = []
    pattern = rf"\b(mit|bei|von|aus|nach|seit|Mit|Bei|Von|Aus|Nach|Seit) ({'|'.join(DATIVE_WRONG)}) ([A-ZÄÖÜ][a-zäöüß]+)\b"
    for m in re.finditer(pattern, text):
        prep, art, noun = m.groups()
        if DATIVE_WRONG[art].endswith("en") and noun.endswith("n"):
            continue  # bei meinen Nachbarn, mit den Kuchen: correct as dative plurals, so not an error.
        correct = m.group()
        out.append(Edit(m.start(), m.end(), correct, f"{prep} {DATIVE_WRONG[art]} {noun}", "case",
                        f"{prep.lower()} always takes the dative: {correct}.",
                        f"{prep.lower()}-এর পরে সবসময় ডেটিভ: {correct}।",
                        "dative", {"A2": "dative"}))
    return out


def accusative(text: str, task: dict) -> list[Edit]:
    """Ich habe einen Hund → Ich habe ein Hund."""
    out = []
    for m in re.finditer(r"\b(einen|keinen) ([A-ZÄÖÜ][a-zäöüß]+)\b", text):
        art, noun = m.groups()
        correct = m.group()
        short = art[:-2]
        out.append(Edit(m.start(), m.end(), correct, f"{short} {noun}", "case",
                        f"{noun} is masculine, and in the accusative {short} becomes {art}: {correct}.",
                        f"{noun} পুংলিঙ্গ, আর অ্যাকুজেটিভে {short} হয়ে যায় {art}: {correct}।",
                        "accusative", {"A1": "accusative"}))
    return out


MOVEMENT = {"gefahren": "fahren", "gegangen": "gehen", "gekommen": "kommen", "geflogen": "fliegen",
            "angekommen": "ankommen", "gelaufen": "laufen", "umgezogen": "umziehen", "gereist": "reisen",
            "zurückgekommen": "zurückkommen", "mitgekommen": "mitkommen", "losgefahren": "losfahren",
            "abgefahren": "abfahren", "zurückgefahren": "zurückfahren", "gewandert": "wandern"}
SEIN_OTHER = {"gewesen": "sein", "geblieben": "bleiben", "aufgestanden": "aufstehen", "eingeschlafen": "einschlafen",
              "passiert": "passieren", "geworden": "werden"}
TO_HABEN = {"bin": "habe", "bist": "hast", "ist": "hat", "sind": "haben", "seid": "habt"}


def perfect_aux(text: str, task: dict) -> list[Edit]:
    """Ich bin gefahren → Ich habe gefahren."""
    out = []
    for _, words, starts in _clauses(text):
        last = words[-1]
        inf = MOVEMENT.get(last) or SEIN_OTHER.get(last)
        if inf is None and len(words) >= 2 and words[-1] in TO_HABEN:  # Subordinate clause: … gefahren bin
            part = words[-2]
            inf = MOVEMENT.get(part) or SEIN_OTHER.get(part)
            if inf:
                s, e = _span(starts, words, len(words) - 2, len(words) - 1)
                out.append(_aux_edit(text, s, e, f"{part} {TO_HABEN[words[-1]]}", inf, part))
            continue
        if inf is None:
            continue
        aux = next((k for k in range(len(words) - 2, max(-1, len(words) - 9), -1) if words[k] in TO_HABEN), None)
        if aux is None:
            continue
        s, e = _span(starts, words, aux, len(words) - 1)
        out.append(_aux_edit(text, s, e, " ".join([TO_HABEN[words[aux]]] + words[aux + 1 :]), inf, last))
    return out


def _aux_edit(text, s, e, wrong, inf, participle) -> Edit:
    correct = text[s:e]
    if participle in MOVEMENT:
        en = f"{inf} is a verb of movement, so its Perfekt is formed with sein: {correct}."
        bn = f"{inf} চলাচলের ক্রিয়া, তাই এর Perfekt হয় sein দিয়ে: {correct}।"
    else:
        en = f"{inf} forms its Perfekt with sein, not haben: {correct}."
        bn = f"{inf}-এর Perfekt হয় sein দিয়ে, haben দিয়ে নয়: {correct}।"
    return Edit(s, e, correct, wrong, "perfect", en, bn, "perfect-aux", {"A1": "perfect-tense"})


IRREGULAR = {"gegessen": ("essen", "geesst"), "getrunken": ("trinken", "getrinkt"), "geschrieben": ("schreiben", "geschreibt"),
             "gesehen": ("sehen", "geseht"), "gefahren": ("fahren", "gefahrt"), "gegangen": ("gehen", "gegeht"),
             "gelesen": ("lesen", "gelest"), "geschlafen": ("schlafen", "geschlaft"), "gefunden": ("finden", "gefindet"),
             "gesprochen": ("sprechen", "gesprecht"), "getroffen": ("treffen", "getrefft"), "genommen": ("nehmen", "genehmt"),
             "geholfen": ("helfen", "gehelft"), "gekommen": ("kommen", "gekommt"), "geblieben": ("bleiben", "gebleibt"),
             "gebacken": ("backen", "gebackt"), "gebracht": ("bringen", "gebringt"), "gedacht": ("denken", "gedenkt"),
             "angekommen": ("ankommen", "angekommt"), "eingeladen": ("einladen", "eingeladet"),
             "geflogen": ("fliegen", "gefliegt"), "mitgebracht": ("mitbringen", "mitgebringt"),
             "angerufen": ("anrufen", "angeruft"), "getragen": ("tragen", "getragt"), "gegeben": ("geben", "gegebt"),
             "gestanden": ("stehen", "gesteht"), "aufgestanden": ("aufstehen", "aufgesteht")}
HABEN_SEIN = {"habe", "hast", "hat", "haben", "habt", "bin", "bist", "ist", "sind", "seid"}


def participle(text: str, task: dict) -> list[Edit]:
    """Ich habe gegessen → Ich habe geesst."""
    out = []
    for _, words, starts in _clauses(text):
        if not HABEN_SEIN & set(words):
            continue
        for i, w in enumerate(words):
            if w in IRREGULAR:
                inf, wrong = IRREGULAR[w]
                s, e = _span(starts, words, i, i)
                out.append(Edit(s, e, w, wrong, "perfect",
                                f"{inf} is irregular: its participle is {w}, not {wrong}.",
                                f"{inf} অনিয়মিত ক্রিয়া: এর পার্টিসিপল {w}, {wrong} নয়।",
                                "participle", {"A1": "perfect-tense"}))
    return out


# (pronoun, correct verb) -> (wrong verb, rule in English, rule in Bengali, lesson)
VERB_FORMS = {
    ("ich", "habe"): ("hat", "With ich, haben becomes habe", "ich-এর সাথে haben হয় habe", "personal-pronouns-and-sein"),
    ("ich", "bin"): ("ist", "With ich, sein becomes bin", "ich-এর সাথে sein হয় bin", "personal-pronouns-and-sein"),
    ("du", "hast"): ("hat", "With du, haben becomes hast", "du-এর সাথে haben হয় hast", "personal-pronouns-and-sein"),
    ("du", "bist"): ("ist", "With du, sein becomes bist", "du-এর সাথে sein হয় bist", "personal-pronouns-and-sein"),
    ("wir", "haben"): ("hat", "With wir, the form is haben; hat goes with er, sie and es",
                         "wir-এর সাথে রূপটি haben; hat হয় er, sie আর es-এর সাথে", "personal-pronouns-and-sein"),
    ("wir", "sind"): ("ist", "With wir, sein becomes sind", "wir-এর সাথে sein হয় sind", "personal-pronouns-and-sein"),
}
for _verb in ("mache", "komme", "wohne", "arbeite", "lerne", "gehe", "spiele", "koche", "brauche", "finde",
              "freue", "hoffe", "suche", "schreibe", "fahre", "kaufe", "besuche", "bleibe", "trinke", "frage"):
    _wrong = _verb[:-1] + ("et" if _verb.endswith(("te", "de")) else "t")
    VERB_FORMS[("ich", _verb)] = (_wrong, "With ich, the verb ends in -e",
                                  "ich-এর সাথে ক্রিয়ার শেষে -e হয়", "regular-verbs-present")


def verb_form(text: str, task: dict) -> list[Edit]:
    """ich habe → ich hat (also inverted: habe ich → hat ich)."""
    out = []
    words = [(m.start(), m.group()) for m in re.finditer(WORD, text)]
    for (s1, w1), (s2, w2) in zip(words, words[1:]):
        if text[s1 + len(w1) : s2] != " ":
            continue
        if (w1.lower(), w2) in VERB_FORMS and w1 in {w1.lower(), w1.capitalize()}:
            pron, verb, inverted = w1, w2, False
        elif w2 == w2.lower() and (w2, w1.lower()) in VERB_FORMS:
            pron, verb, inverted = w2, w1, True
        else:
            continue
        wrong, rule_en, rule_bn, lesson = VERB_FORMS[(pron.lower(), verb.lower())]
        if verb[0].isupper():
            wrong = wrong.capitalize()
        correct = text[s1 : s2 + len(w2)]
        wrong_text = f"{wrong} {pron}" if inverted else f"{pron} {wrong}"
        out.append(Edit(s1, s2 + len(w2), correct, wrong_text, "verb-form",
                        f"{rule_en}: {correct}.", f"{rule_bn}: {correct}।",
                        "verb-form", {"A1": lesson}))
    return out


def capitalisation(text: str, task: dict) -> list[Edit]:
    """einen Kaffee → einen kaffee."""
    out = []
    for m in re.finditer(r"(?<=[a-zäöüß,] )([A-ZÄÖÜ][a-zäöüß]{2,})\b", text):
        word = m.group()
        after = text[m.end() : m.end() + 2]
        if word in SIE_FORMS or after.startswith("-"):
            continue
        if word.endswith("er") and re.match(r" [A-ZÄÖÜ]", after):
            continue  # Kölner Dom: an adjective from a place name.
        out.append(Edit(m.start(), m.end(), word, word[0].lower() + word[1:], "capitalisation",
                        f"In German, nouns and names always start with a capital letter: {word}.",
                        f"জার্মানে বিশেষ্য আর নাম সবসময় বড় হাতের অক্ষরে শুরু হয়: {word}।",
                        "capitalisation", {}))
    return out


# correct -> (wrong, hint in English, hint in Bengali)
EI_IE = ("ei sounds like English 'eye', ie like 'ee'", "ei উচ্চারণ 'আই', আর ie উচ্চারণ 'ঈ'")
SPELLING = {
    "vielleicht": ("vieleicht", "viel + leicht, with two l's", "viel + leicht, দুটি l"),
    "Vielleicht": ("Vieleicht", "viel + leicht, with two l's", "viel + leicht, দুটি l"),
    "Wochenende": ("Wochende", "Woche + Ende", "Woche + Ende"),
    "Geburtstag": ("Geburstag", "Geburt + s + Tag", "Geburt + s + Tag"),
    "interessant": ("interresant", "one r, two s", "একটি r, দুটি s"),
    "Restaurant": ("Restaurent", "it comes from French: -ant", "শব্দটি ফরাসি থেকে এসেছে: -ant"),
    "zusammen": ("zusamen", "double m", "দুটি m"),
    "Kaffee": ("Kafee", "double f and double e", "দুটি f আর দুটি e"),
    "Frühstück": ("Frühstuck", "ü in both parts", "দুই অংশেই ü"),
    "natürlich": ("natürlig", "it ends in -lich", "শেষে -lich"),
    "wirklich": ("wirklig", "it ends in -lich", "শেষে -lich"),
    "Wohnung": ("Wonung", "with h, like wohnen", "wohnen-এর মতো h সহ"),
    "Bahnhof": ("Banhof", "Bahn + Hof", "Bahn + Hof"),
    "Familie": ("Familje", "with ie at the end", "শেষে ie"),
    "Zeit": ("Ziet",) + EI_IE,
    "Arbeit": ("Arbiet",) + EI_IE,
    "Freitag": ("Frietag",) + EI_IE,
    "Freund": ("Freunt", "it ends in -d", "শেষে -d"),
    "Freundin": ("Freundinn", "one n at the end", "শেষে একটি n"),
    "schreiben": ("schrieben",) + EI_IE,
    "Termin": ("Termien", "a short i, no e", "ছোট i, কোনো e নেই"),
    "Entschuldigung": ("Entschuldigun", "it ends in -ung", "শেষে -ung"),
    "Geschenk": ("Geschank", "Geschenk, like schenken", "schenken-এর মতো Geschenk"),
}


def spelling(text: str, task: dict) -> list[Edit]:
    """Wochenende → Wochende."""
    out = []
    for word, (wrong, hint_en, hint_bn) in SPELLING.items():
        for m in re.finditer(rf"\b{word}\b", text):
            out.append(Edit(m.start(), m.end(), word, wrong, "spelling",
                            f"The spelling is {word} ({hint_en}).", f"সঠিক বানান {word} ({hint_bn})।",
                            "spelling", {}))
    return sorted(out, key=lambda e: e.start)


def negation(text: str, task: dict) -> list[Edit]:
    """keine Zeit → nicht Zeit."""
    out = []
    for m in re.finditer(r"\b(kein|keine|keinen) ([A-ZÄÖÜ][a-zäöüß]+)\b", text):
        correct = m.group()
        out.append(Edit(m.start(), m.end(), correct, f"nicht {m.group(2)}", "negation",
                        f"Before a noun, German says no with kein, not nicht: {correct}.",
                        f"বিশেষ্যের আগে না বোঝাতে জার্মানে nicht নয়, kein ব্যবহার হয়: {correct}।",
                        "negation", {"A1": "articles-ein-kein"}))
    return out


INFORMAL = {"Ihnen": "dir", "Ihr": "dein", "Ihre": "deine", "Ihren": "deinen", "Ihrem": "deinem", "Ihrer": "deiner",
            "Ihres": "deines"}


def register(text: str, task: dict) -> list[Edit]:
    """(formal) für Ihre Hilfe → für deine Hilfe."""
    if task["register"] != "formal":
        return []
    out = []
    for m in re.finditer(rf"\b({WORD}) (Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres)\b", text):
        before, word = m.groups()
        if not before.islower():
            continue
        correct = m.group()
        lesson = "personal-pronouns-and-sein" if word == "Ihnen" else "possessive-articles"
        out.append(Edit(m.start(), m.end(), correct, f"{before} {INFORMAL[word]}", "register",
                        f"This is a formal text with Sie, so use {word}, not {INFORMAL[word]}: {correct}.",
                        f"এটি Sie দিয়ে লেখা আনুষ্ঠানিক লেখা, তাই {INFORMAL[word]} নয়, {word} ব্যবহার করুন: {correct}।",
                        "register", {"A1": lesson}))
    return out


PREFIXES = {"an", "ab", "auf", "aus", "ein", "mit", "zurück", "vor", "fern", "los", "weg", "vorbei"}


def separable(text: str, task: dict) -> list[Edit]:
    """Ich rufe dich morgen an → Ich anrufe dich morgen."""
    out = []
    for _, words, starts in _clauses(text):
        if len(words) < 3 or words[0] not in NOM_PRONOUNS:
            continue
        verb, prefix, middle = words[1], words[-1], words[2:-1]
        if (prefix not in PREFIXES or not _is_word(verb) or not verb.islower() or verb in MODALS | AUX
                or len(middle) > 6 or any(x in JOINERS for x in middle) or not all(_is_word(x) for x in middle)):
            continue
        s, e = _span(starts, words, 1, len(words) - 1)
        correct = text[s:e]
        out.append(Edit(s, e, correct, " ".join([prefix + verb] + middle), "separable-verb",
                        f"This is a separable verb: in a main clause the prefix {prefix} goes to the end: {correct}.",
                        f"এটি বিভাজ্য ক্রিয়া: মূল বাক্যে উপসর্গ {prefix} একদম শেষে যায়: {correct}।",
                        "separable", {"A1": "separable-verbs"}))
    return out


def hause(text: str, task: dict) -> list[Edit]:
    """zu Hause ↔ nach Hause."""
    out = []
    for m in re.finditer(r"\b(zu|nach) Hause\b", text):
        correct = m.group()
        if m.group(1) == "zu":
            wrong, en, bn = "nach Hause", ("zu Hause means at home (where?); nach Hause is for going home (where to?): "
                                          f"{correct}."), ("zu Hause মানে বাড়িতে (কোথায়?); nach Hause হলো বাড়ি যাওয়া (কোথায় যাচ্ছেন?): "
                                                           f"{correct}।")
        else:
            wrong, en, bn = "zu Hause", ("nach Hause is for going home (where to?); zu Hause means at home (where?): "
                                        f"{correct}."), ("nach Hause হলো বাড়ি যাওয়া (কোথায় যাচ্ছেন?); zu Hause মানে বাড়িতে (কোথায়?): "
                                                         f"{correct}।")
        out.append(Edit(m.start(), m.end(), correct, wrong, "preposition", en, bn, "hause"))
    return out


DAYS = r"(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag|Wochenende|Abend|Morgen|Nachmittag|Vormittag)"
MONTHS = r"(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Sommer|Winter|Frühling|Herbst)"


def time(text: str, task: dict) -> list[Edit]:
    """am Montag → an Montag; im Juli → in Juli; um 8 Uhr → am 8 Uhr."""
    out = []
    for pattern, wrong_word, en, bn in [
        (rf"\b([Aa]m) {DAYS}\b", "an", "With days and parts of the day you say am (an dem)",
         "দিন আর দিনের অংশের সাথে বলা হয় am (an dem)"),
        (rf"\b([Ii]m) {MONTHS}\b", "in", "With months and seasons you say im (in dem)",
         "মাস আর ঋতুর সাথে বলা হয় im (in dem)"),
        (r"\b([Uu]m) (\d{1,2}(?:[.:]\d\d)?) Uhr\b", "am", "With clock times you say um",
         "ঘড়ির সময়ের সাথে বলা হয় um"),
    ]:
        for m in re.finditer(pattern, text):
            first = m.group(1)
            wrong = (wrong_word.capitalize() if first[0].isupper() else wrong_word) + m.group()[len(first) :]
            correct = m.group()
            out.append(Edit(m.start(), m.end(), correct, wrong, "preposition", f"{en}: {correct}.", f"{bn}: {correct}।",
                            "time"))
    return sorted(out, key=lambda e: e.start)


REFLEXIVE_STEMS = ("freue", "freust", "freut", "freuen", "interessiere", "interessierst", "interessiert",
                   "interessieren", "melde", "meldest", "meldet", "melden", "bedanke", "bedanken", "beeile",
                   "beeilen", "erhole", "erholen", "entschuldige", "entschuldigen", "kümmere", "kümmern",
                   "ärgere", "ärgern", "fühle", "fühlst", "fühlt", "fühlen", "treffen", "verabschiede", "verabschieden")


def reflexive(text: str, task: dict) -> list[Edit]:
    """Ich freue mich auf dich → Ich freue auf dich."""
    out = []
    pattern = rf"\b({'|'.join(REFLEXIVE_STEMS)}) (mich|dich|sich|uns|euch)\b"
    for m in re.finditer(pattern, text):
        verb, pron = m.groups()
        correct = m.group()
        out.append(Edit(m.start(), m.end(), correct, verb, "pronoun",
                        f"This verb is reflexive: it needs the pronoun {pron}: {correct}.",
                        f"এটি আত্মবাচক ক্রিয়া: এর সাথে সর্বনাম {pron} লাগবে: {correct}।",
                        "reflexive", {"A2": "reflexive-verbs"}))
    return out


EDITS = {
    "subclause": subclause,
    "inversion": inversion,
    "modal": modal,
    "dative": dative,
    "accusative": accusative,
    "perfect-aux": perfect_aux,
    "participle": participle,
    "verb-form": verb_form,
    "capitalisation": capitalisation,
    "spelling": spelling,
    "negation": negation,
    "register": register,
    "separable": separable,
    "hause": hause,
    "time": time,
    "reflexive": reflexive,
}


# ---------------------------------------------------------------- meaning errors

@dataclass(frozen=True)
class Confusable:
    correct: str        # The word in the correct text.
    wrong: str          # The word learners put instead (same form, other meaning).
    correct_en: str
    wrong_en: str
    correct_bn: str
    wrong_bn: str
    lower_only: bool = False   # morgen: only when it means tomorrow, never Guten Morgen.
    before: str = ""           # Regex the next word must match (ab only before a number).


def _pairs(rows: list[tuple]) -> list[Confusable]:
    """Each row (a, b, a_en, b_en, a_bn, b_bn, *options) gives a → b and b → a."""
    out = []
    for a, b, a_en, b_en, a_bn, b_bn, *opts in rows:
        out.append(Confusable(a, b, a_en, b_en, a_bn, b_bn, *opts))
        out.append(Confusable(b, a, b_en, a_en, b_bn, a_bn, *opts))
    return out


# Hand-checked pairs: same part of speech and same ending, so swapping one never breaks the grammar,
# only the meaning. Learners mix these up (opposites learnt together, look-alikes such as Gift).
CONFUSABLES = _pairs([
    ("kalt", "heiß", "cold", "hot", "ঠান্ডা", "গরম"),
    ("warm", "kalt", "warm", "cold", "উষ্ণ", "ঠান্ডা"),
    ("groß", "klein", "big", "small", "বড়", "ছোট"),
    ("größer", "kleiner", "bigger", "smaller", "আরও বড়", "আরও ছোট"),
    ("teuer", "billig", "expensive", "cheap", "দামি", "সস্তা"),
    ("günstig", "teuer", "good value", "expensive", "সাশ্রয়ী", "দামি"),
    ("laut", "leise", "loud", "quiet", "জোরে", "আস্তে"),
    ("ruhig", "laut", "quiet and calm", "loud", "শান্ত", "কোলাহলপূর্ণ"),
    ("früh", "spät", "early", "late", "সকাল সকাল", "দেরিতে"),
    ("später", "früher", "later", "earlier", "পরে", "আগে"),
    ("schnell", "langsam", "fast", "slow", "দ্রুত", "ধীরে"),
    ("hell", "dunkel", "bright", "dark", "আলোকিত", "অন্ধকার"),
    ("schwer", "leicht", "hard or heavy", "easy or light", "কঠিন বা ভারী", "সহজ বা হালকা"),
    ("voll", "leer", "full", "empty", "ভরা", "খালি"),
    ("bequem", "unbequem", "comfortable", "uncomfortable", "আরামদায়ক", "অস্বস্তিকর"),
    ("krank", "gesund", "ill", "healthy", "অসুস্থ", "সুস্থ"),
    ("gut", "schlecht", "good", "bad", "ভালো", "খারাপ"),
    ("geduldig", "ungeduldig", "patient", "impatient", "ধৈর্যশীল", "অধৈর্য"),
    ("nett", "unfreundlich", "kind", "unfriendly", "ভদ্র", "রূঢ়"),
    ("interessant", "langweilig", "interesting", "boring", "আকর্ষণীয়", "বিরক্তিকর"),
    ("morgen", "gestern", "tomorrow", "yesterday", "আগামীকাল", "গতকাল", True),
    ("nächste", "letzte", "next", "last", "আগামী", "গত"),
    ("nächsten", "letzten", "next", "last", "আগামী", "গত"),
    ("nächstes", "letztes", "next", "last", "আগামী", "গত"),
    ("ab", "bis", "from", "until", "থেকে", "পর্যন্ত", False, r"\d"),
    ("verloren", "gefunden", "lost", "found", "হারিয়ে গেছে", "খুঁজে পাওয়া গেছে"),
    ("gekauft", "verkauft", "bought", "sold", "কিনেছি", "বিক্রি করেছি"),
    ("vermisse", "verpasse", "miss (a person)", "miss (a bus or a chance)", "কারও অভাব অনুভব করা",
     "বাস বা সুযোগ হাতছাড়া করা"),
    ("verpasst", "vermisst", "missed (a bus or a chance)", "missed (a person)", "বাস বা সুযোগ হাতছাড়া করা",
     "কারও অভাব অনুভব করা"),
    ("verstehe", "vergesse", "understand", "forget", "বুঝি", "ভুলে যাই"),
    ("anmelden", "abmelden", "sign up", "cancel or sign off", "নাম লেখানো", "নাম কাটানো"),
    ("bezahlen", "verdienen", "pay", "earn", "টাকা দেওয়া", "আয় করা"),
    ("geöffnet", "geschlossen", "open", "closed", "খোলা", "বন্ধ"),
    ("beginnt", "endet", "begins", "ends", "শুরু হয়", "শেষ হয়"),
    ("beginnen", "enden", "begin", "end", "শুরু হওয়া", "শেষ হওয়া"),
    ("Frühstück", "Frühling", "breakfast", "spring (the season)", "সকালের নাস্তা", "বসন্তকাল"),
    ("Geschenk", "Gift", "present", "poison", "উপহার", "বিষ"),
    ("Schwimmbad", "Badezimmer", "swimming pool", "bathroom", "সুইমিং পুল", "বাথরুম"),
    ("Monat", "Mond", "month", "moon", "মাস", "চাঁদ"),
    ("Einladung", "Absage", "invitation", "refusal", "আমন্ত্রণ", "প্রত্যাখ্যান"),
    ("Wochen", "Wochenenden", "weeks", "weekends", "সপ্তাহ", "সপ্তাহান্ত"),
])
# Pairs that sound right only one way round (a cold flat, a warm flat: but warm → kalt already has kalt → warm).
CONFUSABLES = [c for c in CONFUSABLES if (c.correct, c.wrong) not in {("kalt", "warm"), ("teuer", "günstig"),
                                                                        ("laut", "ruhig")}]


def meaning_edits(text: str) -> list[Edit]:
    """One edit per place a confusable word stands: kalt → heiß. Whole words only; a word at the start
    of a sentence keeps its capital (Nächste → Letzte)."""
    out = []
    for c in CONFUSABLES:
        forms = [c.correct] if c.lower_only or c.correct[0].isupper() else [c.correct, c.correct.capitalize()]
        for form in forms:
            for m in re.finditer(rf"(?<![\w-]){re.escape(form)}(?![\w-])", text):
                if c.before and not re.match(rf"\s+{c.before}", text[m.end():]):
                    continue
                capital = form != c.correct
                if capital and not _sentence_start(text, m.start()):
                    continue
                wrong = c.wrong.capitalize() if capital else c.wrong
                out.append(Edit(m.start(), m.end(), form, wrong, "word-choice",
                                f"{wrong} means {c.wrong_en}; {form} means {c.correct_en}. Here you need {form}.",
                                f"{wrong} মানে {c.wrong_bn}; {form} মানে {c.correct_bn}। এখানে {form} দরকার।",
                                "meaning"))
    return sorted(out, key=lambda e: e.start)


# Swaps that are wrong whatever the task says: a look-alike word that makes the sentence odd
# (ein Gift kaufen, den Bus vermissen, sich für die Absage bedanken).
ALWAYS_ODD = {("Geschenk", "Gift"), ("Gift", "Geschenk"), ("Frühstück", "Frühling"), ("Frühling", "Frühstück"),
              ("Monat", "Mond"), ("Mond", "Monat"), ("Schwimmbad", "Badezimmer"), ("vermisse", "verpasse"),
              ("verpasst", "vermisst"), ("Einladung", "Absage")}


def _task_german(task: dict) -> list[str]:
    return [task["situation"]["de"]] + [p["de"] for p in task["points"]]


def _mentions(text: str, word: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(word.lower())}(?!\w)", text.lower()) is not None


def meaning_candidates(source: dict) -> list[Edit]:
    """The meaning edits a reader can see are wrong: the task itself uses the correct word (the friend
    is krank, so du bist gesund contradicts it), or the swapped word is odd in any sentence. A swap
    that only gives another plausible statement (groß → klein) is left out: nobody could tell it is
    wrong, and training on it would teach the model to invent meaning errors. Words the kept praise
    and reasons quote are never swapped."""
    praised = source_english(source)
    task = " ".join(_task_german(source["task"]))
    return [e for e in meaning_edits(source["feedback"]["correctedText"])
            if not re.search(rf"(?<!\w){re.escape(e.correct)}(?!\w)", praised)
            and ((e.correct, e.wrong) in ALWAYS_ODD or _mentions(task, e.correct))]


ORDINAL = ["first", "second", "third", "fourth", "fifth"]
ORDINAL_BN = ["প্রথম", "দ্বিতীয়", "তৃতীয়", "চতুর্থ", "পঞ্চম"]


def make_meaning_variant(source: dict, edit: Edit, seed: int, extra: list[Edit] = ()) -> dict:
    """One new example with one word swapped for a confusable one (a meaning error, so accuracy is 1),
    and perhaps grammar errors as well. If a task point uses the swapped word, that point is now
    only partly done, as in the hand-written examples."""
    example = make_variant(source, [edit, *extra], seed)
    rng = random.Random(seed)
    src, fb = source["feedback"], example["feedback"]
    wrong, correct = edit.wrong, edit.correct
    for c in fb["corrections"]:
        if c["original"] == wrong and c["corrected"] == correct:
            c["severity"] = "meaning"
    hit = next((i for i, p in enumerate(source["task"]["points"])
                if _mentions(p["de"], correct) and src["points"][i] == "covered"), None)
    if hit is not None:
        fb["points"][hit] = "partly"
        rest = all(p == "covered" for i, p in enumerate(fb["points"]) if i != hit)
        fb["scores"]["task"] = {"score": task_score(fb["points"]), "reason": {
            "en": f"{wrong} gives the wrong meaning, so the {ORDINAL[hit]} point is only partly done"
                  + ("; the other points are covered." if rest else "; check the other points too."),
            "bn": f"{wrong} ভুল অর্থ দেয়, তাই {ORDINAL_BN[hit]} বিষয়টি আংশিক"
                  + ("; বাকি বিষয়গুলো আছে।" if rest else "; বাকি বিষয়গুলোও দেখুন।"),
        }}
    vocab = min(src["scores"]["vocabulary"]["score"], 2)
    fb["scores"]["vocabulary"] = src["scores"]["vocabulary"] if vocab == src["scores"]["vocabulary"]["score"] else {
        "score": vocab, "reason": {
            "en": f"Good words for the task, but {wrong} says something else than you mean.",
            "bn": f"কাজের জন্য ভালো শব্দ, তবে {wrong} আপনি যা বোঝাতে চান তার থেকে অন্য কিছু বলে।",
        }}
    topics = list(dict.fromkeys(e.topic for e in extra))
    also_en = f" Also {_join([TOPICS[t][0] for t in topics], 'and')}." if topics else ""
    also_bn = f" এছাড়া {_join([TOPICS[t][1] for t in topics], 'আর')}।" if topics else ""
    fb["scores"]["accuracy"] = {"score": 1, "reason": {
        "en": f"{wrong} changes the meaning, so the reader gets the wrong message.{also_en}",
        "bn": f"{wrong} অর্থ বদলে দেয়, তাই পাঠক ভুল বার্তা পান।{also_bn}",
    }}
    opening = rng.choice(SUMMARY_COMPLETE if all(p == "covered" for p in fb["points"]) else SUMMARY_GAPS)
    then_en = f" Then practise {_join([TOPICS[t][0] for t in topics], 'and')}." if topics else ""
    then_bn = f" তারপর {_join([TOPICS[t][1] for t in topics], 'আর')} অনুশীলন করুন।" if topics else ""
    fb["summary"] = {"en": f"{opening[0]} Check the meaning of {wrong}: here you need {correct}.{then_en}",
                     "bn": f"{opening[1]} {wrong}-এর অর্থ খেয়াল করুন: এখানে {correct} দরকার।{then_bn}"}
    example["review"]["notes"] = example["review"]["notes"].replace("errors put in by rule",
                                                                    "a meaning error put in from the confusable list")
    return example


# ---------------------------------------------------------------- sources and variants

def source_english(example: dict) -> str:
    """The English the variant keeps (praise; task, coherence and vocabulary reasons): German quoted there must
    stay correct. The accuracy reason is not kept, so it does not count."""
    fb = example["feedback"]
    parts = [fb["praise"]["en"]] + [fb["scores"][name]["reason"]["en"] for name in ("task", "coherence", "vocabulary")]
    return " ".join(parts)


def sources() -> list[dict]:
    """Hand-written training examples whose corrected text can carry new errors."""
    out = []
    for path in sorted(DATA.glob("*/*.json")):
        if not SOURCE.fullmatch(path.name):
            continue
        example = json.loads(path.read_text(encoding="utf-8"))
        fb = example["feedback"]
        if _goes_to_valid(example["task"]["id"]):
            continue
        if any(c["severity"] == "meaning" or c["type"] == "register" for c in fb["corrections"]):
            continue  # The points, coherence or praise may depend on that mistake.
        if re.search(r"\b(wrong|mistake|mistakes|only|fix)\b", source_english(example), re.I):
            continue
        example["_name"] = path.stem
        example["_path"] = path
        out.append(example)
    return out


def candidate_edits(source: dict) -> list[Edit]:
    """Every edit the rules offer for this source, minus those that break praised words."""
    text, task = source["feedback"]["correctedText"], source["task"]
    praised = source_english(source)
    edits = []
    for rule in EDITS.values():
        edits += [e for e in rule(text, task)
                  if not any(re.search(rf"(?<!\w){re.escape(k)}(?!\w)", praised) for k in e.keys)]
    return sorted(edits, key=lambda e: (e.start, e.end, e.topic))


def _number(n: int) -> tuple[str, str]:
    return {1: ("One mistake", "একটি ভুল"), 2: ("Two mistakes", "দুটি ভুল"), 3: ("Three mistakes", "তিনটি ভুল")}[n]


def _join(items: list[str], word: str) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + f" {word} " + items[-1]


SUMMARY_COMPLETE = [
    ("A complete text that does what the task asks.", "একটি সম্পূর্ণ লেখা, কাজে যা চাওয়া হয়েছে তা করেছে।"),
    ("The content is complete and easy to follow.", "বিষয়বস্তু সম্পূর্ণ আর সহজে বোঝা যায়।"),
    ("A clear text that covers the task.", "একটি পরিষ্কার লেখা, কাজের সব বিষয় আছে।"),
]
SUMMARY_GAPS = [
    ("The text works, but check the task points again.", "লেখাটি কাজ করে, তবে কাজের বিষয়গুলো আরেকবার দেখুন।"),
    ("A clear text, but not every task point is fully answered.", "পরিষ্কার লেখা, তবে কাজের প্রতিটি বিষয়ের পুরো উত্তর নেই।"),
]
PRACTISE = [("Practise {}.", "{} অনুশীলন করুন।"), ("Next, work on {}.", "এরপর {} নিয়ে কাজ করুন।")]


def make_variant(source: dict, edits: list[Edit], seed: int) -> dict:
    """One new example: the source's corrected text with these edits put in, and its feedback."""
    rng = random.Random(seed)
    task, src = source["task"], source["feedback"]
    text = src["correctedText"]
    edits = sorted(edits, key=lambda e: e.start)
    answer = text
    for e in reversed(edits):
        answer = answer[: e.start] + e.wrong + answer[e.end :]

    topics = list(dict.fromkeys(e.topic for e in edits))
    topics_en = [TOPICS[t][0] for t in topics]
    topics_bn = [TOPICS[t][1] for t in topics]
    count_en, count_bn = _number(len(edits))
    level = LEVELS.index(task["level"])
    practice: list[str] = []
    for e in edits:
        slug = next((s for lv, s in sorted(e.practice.items(), key=lambda kv: -LEVELS.index(kv[0]))
                     if LEVELS.index(lv) <= level), None)
        if slug and slug not in practice:
            practice.append(slug)

    opening = rng.choice(SUMMARY_COMPLETE if all(p == "covered" for p in src["points"]) else SUMMARY_GAPS)
    practise = rng.choice(PRACTISE)
    feedback = {
        "version": 1,
        "points": list(src["points"]),
        "scores": {
            "task": src["scores"]["task"],
            "coherence": src["scores"]["coherence"],
            "vocabulary": src["scores"]["vocabulary"],
            "accuracy": {"score": 2, "reason": {
                "en": f"{count_en}: {_join(topics_en, 'and')}. The meaning is clear.",
                "bn": f"{count_bn}: {_join(topics_bn, 'আর')}। অর্থ পরিষ্কার।",
            }},
        },
        "corrections": [
            {"original": e.wrong, "corrected": e.correct, "type": e.type, "severity": "error",
             "explain": {"en": e.en, "bn": e.bn}}
            for e in edits
        ],
        "correctedText": text,
        "praise": src["praise"],
        "summary": {
            "en": f"{opening[0]} {practise[0].format(_join(topics_en, 'and'))}",
            "bn": f"{opening[1]} {practise[1].format(_join(topics_bn, 'আর'))}",
        },
        "practice": practice[:2],
    }
    return {
        "task": task,
        "answer": answer,
        "feedback": feedback,
        "review": {
            "german": "draft",
            "bengali": "draft",
            "notes": f"Generated by augment.py from data/{task['id']}/{source['_name']}.json: errors put in by rule, "
                     "explanations from templates. Needs a teacher check and a native Bengali check.",
        },
    }


def quotes_land_where_put(text: str, edits: list[Edit]) -> bool:
    """Each quote must be found first exactly where it was put: the checker, the evaluator and
    repair.py all take the first free place, so a quote that also occurs earlier (jahr inside
    Neujahr) would point at the wrong words."""
    from repair import _locate

    edits = sorted(edits, key=lambda e: e.start)
    answer, offset, intended = text, 0, []
    for e in edits:
        intended.append((e.start + offset, e.start + offset + len(e.wrong)))
        offset += len(e.wrong) - len(e.correct)
    for e in reversed(edits):
        answer = answer[: e.start] + e.wrong + answer[e.end :]
    used: list[tuple[int, int]] = []
    for e, span in zip(edits, intended):
        found = _locate(answer, e.wrong, used)
        if found != span:
            return False
        used.append(found)
    return True


def _seed(*parts: object) -> int:
    return int.from_bytes(hashlib.sha256("/".join(map(str, parts)).encode()).digest()[:8], "big")


EASY_TOPICS = {"capitalisation": 0.15, "verb-form": 0.15, "spelling": 0.12}  # Most share of all corrections.


def plan() -> list[tuple[Path, dict]]:
    """Every generated example and where it goes. Deterministic.

    Grammar: sources are visited round by round, one new variant each, until each has
    MAX_GRAMMAR_PER_SOURCE. The easy rules (capital letters, verb endings, spelling) fit almost
    every text, so each may make only a limited share of the corrections; rarer rules are tried first.
    Meaning: then up to MAX_MEANING_PER_SOURCE variants with one confusable word swapped, first
    alone, then together with one grammar error.
    """
    srcs = [s for s in sources() if candidate_edits(s) or meaning_candidates(s)]
    slugs = load_grammar_slugs()
    # Answers already taken: a variant may not repeat a hand-written answer (or another variant).
    taken = {(e["task"]["id"], normalise(e["answer"]))
             for e in (json.loads(p.read_text(encoding="utf-8")) for p in DATA.glob("*/*.json") if SOURCE.fullmatch(p.name))}
    used = {t: 0 for t in TOPICS}
    state = {id(s): {"rng": random.Random(_seed(s["task"]["id"], s["_name"])), "seen": set(), "letter": 0,
                     "cands": candidate_edits(s), "most": max(1, min(MAX_ERRORS, word_count(s["feedback"]["correctedText"]) // 8))}
             for s in srcs}
    out: list[tuple[Path, dict]] = []

    scale = 1.0  # Grows when a whole round adds nothing, so the target is still reached.

    def allowed(topic: str) -> bool:
        share = EASY_TOPICS.get(topic)
        return share is None or used[topic] < min(0.5, share * scale) * (sum(used.values()) + 20)

    def accept(src: dict, example: dict, edits: list[Edit]) -> bool:
        task = src["task"]
        answer_key = (task["id"], normalise(example["answer"]))
        if (answer_key in taken or not quotes_land_where_put(src["feedback"]["correctedText"], edits)
                or check(task, example["answer"], example["feedback"], slugs)):
            return False
        taken.add(answer_key)
        st = state[id(src)]
        out.append((DATA / task["id"] / f"{src['_name']}{chr(ord('a') + st['letter'])}.json", example))
        st["letter"] += 1
        return True

    for _round in range(200):
        progress = False
        for src in srcs:
            st = state[id(src)]
            if st["letter"] >= MAX_GRAMMAR_PER_SOURCE or not st["cands"]:
                continue
            task = src["task"]
            for _attempt in range(6):
                k = st["rng"].randint(1, st["most"])
                pool = st["cands"][:]
                st["rng"].shuffle(pool)
                pool.sort(key=lambda e: used[e.topic])  # Rarer rules first; the shuffle breaks ties.
                chosen: list[Edit] = []
                for e in pool:
                    if len(chosen) == k:
                        break
                    if not allowed(e.topic) or any(e.topic == c.topic or not (e.end <= c.start or e.start >= c.end) for c in chosen):
                        continue
                    chosen.append(e)
                key = tuple(sorted((e.start, e.end, e.wrong) for e in chosen))
                if not chosen or key in st["seen"]:
                    continue
                st["seen"].add(key)
                example = make_variant(src, chosen, _seed(task["id"], src["_name"], st["letter"]))
                if not accept(src, example, chosen):
                    continue
                for e in chosen:
                    used[e.topic] += 1
                progress = True
                break
        if not progress:
            if scale >= 3.5:
                break
            scale *= 1.25

    for src in srcs:
        st, task = state[id(src)], src["task"]
        swaps = meaning_candidates(src)
        tries: list[tuple[Edit, list[Edit]]] = [(m, []) for m in swaps]
        for m in swaps:
            grammar = [g for g in st["cands"] if g.end <= m.start or g.start >= m.end]
            st["rng"].shuffle(grammar)
            tries += [(m, [g]) for g in grammar[:4]]
        made = 0
        for m, extra in tries:
            if made == MAX_MEANING_PER_SOURCE:
                break
            example = make_meaning_variant(src, m, _seed(task["id"], src["_name"], st["letter"], "meaning"), extra)
            if accept(src, example, [m, *extra]):
                made += 1
    return out


def main(argv: list[str]) -> int:
    for old in DATA.glob("*/*.json"):
        if GENERATED.fullmatch(old.name):
            old.unlink()
    planned = plan()
    tasks = load_tasks()
    for path, example in planned:
        if task_mismatch(example["task"], tasks):
            raise ValueError(f"{path}: task differs from its task file")
        path.write_text(json.dumps(example, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    topics: dict[str, int] = {}
    for _, example in planned:
        for c in example["feedback"]["corrections"]:
            topics[c["type"]] = topics.get(c["type"], 0) + 1
    print(f"{len(planned)} generated from {len(sources())} sources; {len(example_paths())} example files in all")
    print("corrections by type:", dict(sorted(topics.items(), key=lambda kv: -kv[1])))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
