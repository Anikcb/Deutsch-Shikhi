"""Checks the grammar claims in a correction's English explanation.

Kaggle run 2 often gave a correction an explanation whose rule is false or does not fit the quote:
"Kind is masculine", "in always takes the dative", "freuen is separable: the prefix mich goes to
the end", "After kein the verb goes to the end". A learner cannot tell such a rule from a true one,
so a false rule is worse than no explanation.

explanation_problems() finds the claims a program can verify and returns one Problem per false
claim. It only judges claims it understands; anything else passes. The checks:

  explain-after        "After X … the verb goes to the end": X must be a conjunction that does
                       that (weil, dass, ob, wenn …) and must be in the quote; never "comes second".
  explain-preposition  "P (always) takes the dative/accusative": P must be in the quote (or the
                       explanation's example), the case
                       must be P's case, and a two-way preposition (in, an, auf …) never "always"
                       takes one case.
  explain-same         "X becomes X".
  explain-ein          "ein becomes Y": Y must be einen, einem, einer or eines.
  explain-gender       "N is masculine/feminine/neuter": N must be a noun of that gender (checked
                       for the nouns below and the -ung/-heit/-chen endings), and einen goes only
                       with masculine nouns.
  explain-separable    "the prefix P goes to the end": P must be a separable prefix and be in the
                       fix; "V is separable": V must start with one.
  explain-modal        "a modal verb like M … the infinitive I": M must be a modal, I an infinitive
                       that is in the fix.
  explain-sein         "… with sein": a reflexive verb never takes sein (bin mich …).
  explain-register     "use Sie" / "use du": the fix must contain a Sie / du form.
  explain-reflexive    "reflexive … the pronoun X": X must be a reflexive pronoun.
  type-capitalisation  a correction typed capitalisation may only change capital letters.
  type-spelling        a correction typed spelling must keep the word (not gutter → besser).

    from explain_check import explanation_problems
    problems = explanation_problems(correction)   # [] when every checkable claim holds
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher

from check_feedback import Problem, normalise

WORD = r"[A-Za-zÄÖÜäöüß]+"

SUBORDINATORS = {"weil", "dass", "ob", "wenn", "als", "obwohl", "damit", "bevor", "nachdem", "während",
                 "seit", "seitdem", "bis", "sodass", "falls", "ehe"}
# Words that start a main clause and keep the verb second: they never send it to the end.
VERB_SECOND_STARTERS = {"am", "im", "um", "jeden", "jede", "dann", "danach", "deshalb", "deswegen", "darum",
                        "trotzdem", "also", "heute", "gestern", "morgen", "leider", "vielleicht", "jetzt",
                        "letzte", "letztes", "letzten", "nächste", "nächstes", "nächsten", "zuerst", "später",
                        "kein", "keine", "nicht", "aber", "und", "denn", "oder", "sondern", "gibt", "es"}

DATIVE_ONLY = {"mit", "bei", "von", "aus", "nach", "seit", "zu", "gegenüber", "außer"}
ACCUSATIVE_ONLY = {"für", "durch", "gegen", "ohne", "um"}
TWO_WAY = {"in", "an", "auf", "über", "unter", "vor", "hinter", "neben", "zwischen"}
PREPOSITIONS = DATIVE_ONLY | ACCUSATIVE_ONLY | TWO_WAY
CONTRACTIONS = {"im": "in", "ins": "in", "am": "an", "ans": "an", "vom": "von", "zum": "zu", "zur": "zu",
                "beim": "bei", "aufs": "auf", "fürs": "für"}

SEPARABLE_PREFIXES = {"ab", "an", "auf", "aus", "bei", "ein", "fern", "fest", "frei", "her", "hin", "kennen",
                      "los", "mit", "nach", "spazieren", "statt", "teil", "um", "vor", "vorbei", "weg",
                      "wieder", "zu", "zurück", "zusammen", "dabei", "heim", "weiter"}

MODALS = {"kann", "kannst", "können", "könnt", "konnte", "konnten", "könnte", "könntest", "könnten",
          "muss", "musst", "müssen", "müsst", "musste", "mussten", "müsste",
          "darf", "darfst", "dürfen", "dürft", "durfte", "dürfte",
          "soll", "sollst", "sollen", "sollt", "sollte", "solltest", "sollten",
          "will", "willst", "wollen", "wollt", "wollte", "wollten",
          "möchte", "möchtest", "möchten", "möchtet", "mag", "magst", "mögen", "mochte"}
ENGLISH_WORDS = {"the", "a", "an", "you", "it", "comes", "goes", "come", "go", "is", "each", "both", "that",
                 "this", "there", "we", "all", "your", "its", "also", "too"}
ENGLISH_AFTER_INFINITIVE = {"goes", "go", "comes", "come", "is", "stays", "moves", "at", "to", "then", "must"}

SIE_FORMS = {"Sie", "Ihnen", "Ihr", "Ihre", "Ihren", "Ihrem", "Ihrer", "Ihres"}
DU_FORMS = {"du", "dich", "dir", "dein", "deine", "deinen", "deinem", "deiner", "deines",
            "ihr", "euch", "euer", "eure", "euren", "eurem", "eurer"}
REFLEXIVE_PRONOUNS = {"mich", "dich", "sich", "uns", "euch", "mir", "dir"}
SEIN_FORMS = {"bin", "bist", "ist", "sind", "seid"}
REFLEXIVE = {"mich", "dich", "sich", "uns", "euch"}

M, F, N = "masculine", "feminine", "neuter"
# Common A1/A2 nouns. A compound takes the gender of its last part (Ersatzschlüssel → Schlüssel),
# so the entries are also matched as word endings; short or ambiguous words (See, Tor, Ende) are left out.
GENDERS = {
    **dict.fromkeys(
        "termin kurs zug bus bahnhof flughafen hafen tag monat abend morgen mittag nachmittag vormittag kuchen käse "
        "salat kaffee tee saft apfel fisch reis park platz balkon garten aufzug schlüssel techniker arzt lehrer freund "
        "bruder vater sohn mann onkel opa nachbar kollege chef vermieter hausmeister postbote koch kellner verkäufer "
        "student job beruf plan rabatt preis brief tisch stuhl schrank computer laptop router fernseher turm dom markt "
        "laden raum unterricht test urlaub besuch umzug lärm regen schnee winter sommer frühling herbst januar februar "
        "märz april mai juni juli august september oktober november dezember fuß kopf bauch arm rücken hals husten "
        "schnupfen unfall pass ausweis vertrag wunsch spaß tipp fehler satz text film sport fußball verein pokal ball "
        "weg stock eingang sari döner gast kunde name wagen teilnehmer gutschein rand mond blick fluss strand berg wein "
        "gruß ausflug spaziergang karneval abschluss zoo antrag lohn beitrag hund baum kalender kühlschrank tag".split(), M),
    **dict.fromkeys(
        "wohnung stunde woche minute uhr zeit party pause verspätung heizung küche tür wand straße stadt schule klasse "
        "arbeit stelle firma bäckerei apotheke bibliothek uni familie mutter schwester tochter frau freundin oma tante "
        "kollegin lehrerin nachbarin kusine cousine hand nase jacke hose farbe größe tasche flasche tasse kiste suppe "
        "pizza milch butter wurst torte frage antwort nachricht idee einladung hochzeit feier reise fahrt bahn prüfung "
        "hausaufgabe lektion gebühr miete adresse nummer bestellung rechnung brücke kirche post bank sprache musik "
        "gruppe sonne liebe angst lust hilfe ausbildung anzeige kasse wäsche göttin lok strecke messe seite "
        "besprechung tour bedienung portion nacht rezeption ruhe leihfrist frist stelle praxis katze blume".split(), F),
    **dict.fromkeys(
        "kind haus zimmer bad bett sofa fenster auto fahrrad taxi ticket buch heft paket geschenk geld essen brot wasser "
        "bier obst gemüse fleisch restaurant café hotel kino museum theater büro amt jobcenter zentrum land dorf jahr "
        "wochenende fest problem wetter telefon handy internet formular dokument zertifikat studio training gespräch "
        "konzert spiel team mädchen baby gehalt lied bild foto kleid hemd thema wort deutsch englisch frühstück viertel "
        "stück glas kabel signal schiff boot meer gebet gepäck angebot datum gift pulver kostüm herz visum semester "
        "praktikum leben ticket".split(), N),
}
SUFFIX_GENDERS = [("ung", F), ("heit", F), ("keit", F), ("schaft", F), ("tion", F), ("tät", F),
                  ("chen", N), ("lein", N), ("ment", N)]
NOT_NOUNS = {"it", "this", "that", "which", "word", "noun", "verb", "one"}


def _tokens(text: str) -> set[str]:
    words = {w.lower() for w in re.findall(WORD, text)}
    return words | {CONTRACTIONS[w] for w in words if w in CONTRACTIONS}


def gender_of(noun: str) -> str | None:
    """The gender of a noun if this module knows it (a listed noun, a compound ending in one, or a suffix rule)."""
    word = noun.lower()
    if word in GENDERS:
        return GENDERS[word]
    endings = [e for e in GENDERS if len(e) >= 3 and word.endswith(e)]
    if endings:
        return GENDERS[max(endings, key=len)]
    for suffix, gender in SUFFIX_GENDERS:
        if word.endswith(suffix) and len(word) > len(suffix) + 1:
            return gender
    return None


def _sentence_from(text: str, start: int) -> str:
    end = text.find(".", start)
    return text[start:] if end < 0 else text[start:end]


def _after(en: str, quote: set[str], add) -> None:
    for m in re.finditer(rf"\bafter ({WORD}(?:(?:, | and | or ){WORD})*)", en, re.I):
        items = [w.lower() for w in re.findall(WORD, m.group(1)) if w.lower() not in {"and", "or"}]
        sentence = _sentence_from(en, m.end())
        says_end = re.search(r"\bend\b|\blast\b", sentence) is not None
        says_second = re.search(r"\bsecond\b", sentence) is not None
        first = items[0]
        following = re.match(rf"\s*({WORD})", en[m.end():])
        # "After Seit sieben Tagen the verb …": a phrase, so seit is a preposition here, not a conjunction.
        phrase = following is not None and following.group(1).lower() not in ENGLISH_WORDS
        if first in SUBORDINATORS and not phrase:
            if says_second and not says_end:
                add("explain-after", f"after '{first}' the verb goes to the end, not second")
            elif says_end and not {i for i in items if i in SUBORDINATORS} & quote:
                add("explain-after", f"the explanation names '{m.group(1)}', which is not in the quote")
        elif first in VERB_SECOND_STARTERS and says_end and not says_second:
            add("explain-after", f"after '{first}' the verb stays second; it does not go to the end")


def _prepositions(en: str, quote: set[str], add) -> None:
    for m in re.finditer(r"\b(always\s+|only\s+)?takes?\s+(?:only\s+)?the\s+(dative|accusative|dativ|akkusativ)\b",
                         en, re.I):
        named: list[str] = []
        for token in reversed(re.findall(rf"{WORD}|,", en[: m.start()])):
            low = token.lower()
            if low in {",", "and", "or", "und"}:
                continue
            if low not in PREPOSITIONS:
                break
            named.append(low)
        if not named:
            continue
        case = "dative" if m.group(2).lower().startswith("dativ") else "accusative"
        # The preposition may sit just before the quote; the explanation's own example then shows it.
        if not set(named) & (quote | _tokens(en[m.end():])):
            add("explain-preposition", f"'{', '.join(reversed(named))}' is not in the quote")
        if m.group(1) and m.group(1).strip().lower() == "always" and set(named) & TWO_WAY:
            add("explain-preposition", f"'{', '.join(sorted(set(named) & TWO_WAY))}' can take either case")
        wrong = set(named) & (ACCUSATIVE_ONLY if case == "dative" else DATIVE_ONLY)
        if wrong:
            add("explain-preposition", f"'{', '.join(sorted(wrong))}' does not take the {case}")


def _becomes(en: str, fixed: set[str], add) -> None:
    for m in re.finditer(rf"\b({WORD}) becomes ({WORD})", en):
        before, after = m.group(1), m.group(2)
        if before.lower() == after.lower():
            add("explain-same", f"'{before} becomes {after}' changes nothing")
        if before == "ein" and after.lower() not in {"einen", "einem", "einer", "eines"}:
            add("explain-ein", f"ein becomes {after}: only einen, einem, einer or eines are forms of ein")


def _genders(en: str, add) -> None:
    for m in re.finditer(rf"\b({WORD}) is (masculine|feminine|neuter)\b", en):
        word, claim = m.group(1), m.group(2)
        if word.lower() in NOT_NOUNS:
            continue
        if word[0].islower():
            add("explain-gender", f"'{word}' is not a noun, so it has no gender")
            continue
        known = gender_of(word)
        if known and known != claim:
            add("explain-gender", f"{word} is {known}, not {claim}")
        elif claim != M and re.search(r"\bbecomes einen\b", _sentence_from(en, m.start())):
            add("explain-gender", f"einen is only for masculine nouns, but {word} is called {claim}")


def _separable(en: str, fixed: set[str], add) -> None:
    for m in re.finditer(rf"\bprefix ({WORD})", en):
        prefix = m.group(1).lower()
        if prefix not in SEPARABLE_PREFIXES:
            add("explain-separable", f"'{prefix}' is not a separable prefix")
        elif prefix not in fixed:
            add("explain-separable", f"the prefix '{prefix}' is not in the fix")
    for m in re.finditer(rf"\b({WORD}) is (?:a )?separable\b", en):
        verb = m.group(1).lower()
        if verb in NOT_NOUNS:
            continue
        if not any(verb.startswith(p) and len(verb) > len(p) + 2 for p in SEPARABLE_PREFIXES):
            add("explain-separable", f"'{verb}' is not a separable verb")


def _modal(en: str, fixed: set[str], add) -> None:
    for m in re.finditer(rf"\bmodal verb like ({WORD})", en):
        if m.group(1).lower() not in MODALS:
            add("explain-modal", f"'{m.group(1)}' is not a modal verb")
    for m in re.finditer(rf"\bthe infinitive ({WORD})", en):
        word = m.group(1).lower()
        if word in ENGLISH_AFTER_INFINITIVE:
            continue
        if not word.endswith("n") or word not in fixed:
            add("explain-modal", f"'{m.group(1)}' is not an infinitive in the fix")


def _sein(en: str, corrected: str, add) -> None:
    if not re.search(r"\bwith sein\b|\btakes? sein\b|\buses? sein\b", en):
        return
    words = [w.lower() for w in re.findall(WORD, corrected)]
    if any(a in SEIN_FORMS and b in REFLEXIVE for a, b in zip(words, words[1:])):
        add("explain-sein", "a reflexive verb forms its Perfekt with haben, never with sein")


def _register(en: str, corrected: str, add) -> None:
    words = set(re.findall(WORD, corrected))
    for m in re.finditer(r"\b[Uu]se (?:the polite )?(Sie|du)\b", en):
        if m.group(1) == "Sie" and not words & SIE_FORMS:
            add("explain-register", "the explanation says Sie, but the fix has no Sie form")
        if m.group(1) == "du" and not {w.lower() for w in words} & DU_FORMS:
            add("explain-register", "the explanation says du, but the fix has no du form")


def _reflexive(en: str, add) -> None:
    if "reflexive" not in en:
        return
    for m in re.finditer(rf"\bpronoun ({WORD})", en):
        if m.group(1).lower() not in REFLEXIVE_PRONOUNS:
            add("explain-reflexive", f"'{m.group(1)}' is not a reflexive pronoun")


def explanation_problems(correction: object) -> list[Problem]:
    """False or unfitting grammar claims in one correction's English explanation. Never raises."""
    if not isinstance(correction, dict):
        return []
    original, corrected = correction.get("original"), correction.get("corrected")
    explain = correction.get("explain")
    en = explain.get("en") if isinstance(explain, dict) else None
    if not all(isinstance(x, str) for x in (original, corrected, en)):
        return []

    problems: list[Problem] = []
    add = lambda code, message: problems.append(Problem(code, message))  # noqa: E731
    quote, fixed = _tokens(original) | _tokens(corrected), _tokens(corrected)

    _after(en, quote, add)
    _prepositions(en, quote, add)
    _becomes(en, fixed, add)
    _genders(en, add)
    _separable(en, fixed, add)
    _modal(en, fixed, add)
    _sein(en, corrected, add)
    _register(en, corrected, add)
    _reflexive(en, add)
    if correction.get("type") == "spelling":
        a, b = normalise(original).lower(), normalise(corrected).lower()
        if SequenceMatcher(None, a, b).ratio() < 0.5:
            add("type-spelling", f"'{original}' → '{corrected}' is a different word, not a spelling fix")
    if correction.get("type") == "capitalisation" and normalise(original).lower() != normalise(corrected).lower():
        add("type-capitalisation", "a capitalisation fix may only change capital letters")
    return problems
