#!/usr/bin/env python3
"""Build Deutsch-Shikhi vocabulary files from German Wiktionary.

Reads a headword list (word, part of speech, topic), fetches each page from
de.wiktionary.org through the MediaWiki API, and extracts:

  * nouns: article and plural
  * verbs: present tense, Präteritum, Partizip II, auxiliary, separable prefix
  * English and Bengali translations of the first meaning
  * one short example sentence

Curated values in ``curated_<level>.json`` (Bengali meanings, example sentences)
fill gaps or replace Wiktionary values. Bengali meanings that did not come from
Wiktionary are listed in ``needsReview`` so an editor can check them.

Wiktionary content is licensed CC BY-SA 4.0; every entry records its source URL.

Usage:
    python3 scrape_wiktionary.py --level A1
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://de.wiktionary.org/w/api.php"
PAGE_URL = "https://de.wiktionary.org/wiki/"
USER_AGENT = "DeutschShikhi-vocab-scraper/0.1 (educational language-learning project)"
BATCH_SIZE = 50
PAUSE_SECONDS = 1.0

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
CACHE_DIR = HERE / ".cache"

WORTART = {
    "noun": {"Substantiv"},
    "verb": {"Verb", "Hilfsverb", "Modalverb"},
    "adjective": {"Adjektiv"},
    "adverb": {"Adverb", "Temporaladverb", "Lokaladverb", "Gradpartikel", "Modaladverb"},
    "conjunction": {"Subjunktion", "Konjunktion", "Konjunktionaladverb"},
    "other": {"Interjektion", "Grußformel", "Antwortpartikel", "Partikel", "Adverb"},
}
REFLEXIVE = {"ich": "mich", "du": "dich", "er": "sich", "wir": "uns", "ihr": "euch", "sie": "sich"}
GENUS = {"m": "der", "f": "die", "n": "das"}
PERSONS = ["ich", "du", "er", "wir", "ihr", "sie"]


# --------------------------------------------------------------------------- fetching


def cache_file(title: str) -> Path:
    """Cache path for a page. A hash keeps 'Essen' and 'essen' apart on case-insensitive disks."""
    digest = hashlib.sha1(title.encode("utf-8")).hexdigest()[:12]
    return CACHE_DIR / f"{digest}.txt"


def fetch_wikitext(titles: list[str]) -> dict[str, str]:
    """Return {title: wikitext} for every title, using the on-disk cache when possible."""
    CACHE_DIR.mkdir(exist_ok=True)
    result: dict[str, str] = {}
    missing = []
    for title in titles:
        cached = cache_file(title)
        if cached.exists():
            result[title] = cached.read_text(encoding="utf-8")
        else:
            missing.append(title)

    for start in range(0, len(missing), BATCH_SIZE):
        batch = missing[start : start + BATCH_SIZE]
        params = {
            "action": "query",
            "format": "json",
            "formatversion": "2",
            "prop": "revisions",
            "rvprop": "content",
            "rvslots": "main",
            "titles": "|".join(batch),
        }
        request = urllib.request.Request(
            f"{API}?{urllib.parse.urlencode(params)}", headers={"User-Agent": USER_AGENT}
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.load(response)
        for page in data["query"]["pages"]:
            if page.get("missing"):
                continue
            text = page["revisions"][0]["slots"]["main"]["content"]
            result[page["title"]] = text
            cache_file(page["title"]).write_text(text, encoding="utf-8")
        print(f"  fetched {start + len(batch)}/{len(missing)} pages", file=sys.stderr)
        time.sleep(PAUSE_SECONDS)
    return result


# --------------------------------------------------------------------------- parsing


def german_section(wikitext: str) -> str:
    """All parts of the page about German words (pages also cover other languages)."""
    parts = re.split(r"^(?=== .*\(\{\{Sprache\|)", wikitext, flags=re.M)
    return "\n".join(part for part in parts if part.startswith("==") and "{{Sprache|Deutsch}}" in part.split("\n", 1)[0])


def word_class_section(section: str, pos: str) -> str:
    """The first sub-section whose word class (Wortart) matches ``pos``."""
    parts = [p for p in re.split(r"^(?==== \{\{Wortart\|)", section, flags=re.M) if p.startswith("===")]
    wanted = WORTART[pos]
    for part in parts:
        header = part.split("\n", 1)[0]
        if wanted & set(re.findall(r"\{\{Wortart\|([^|}]+)", header)):
            return part
    # Small function words carry many labels (Partikel, Indefinitpronomen, ...): take the first.
    if pos in ("adverb", "conjunction", "other") and parts:
        return parts[0]
    return ""


def template_params(text: str, name: str) -> dict[str, str]:
    """Parameters of a multi-line template such as {{Deutsch Verb Übersicht ...}}."""
    match = re.search(r"\{\{" + re.escape(name) + r"[^\n]*\n(.*?)\n\}\}", text, re.S)
    if not match:
        return {}
    params = {}
    for line in match.group(1).split("\n"):
        if line.startswith("|") and "=" in line:
            key, _, value = line[1:].partition("=")
            params[key.strip()] = value.strip()
    return params


def first(params: dict[str, str], *keys: str) -> str | None:
    for key in keys:
        value = params.get(key)
        if value and value not in ("—", "-", "–"):
            return value
    return None


def translations(section: str, lang: str, limit: int) -> list[str]:
    """Translations into ``lang`` from the first translation table (= the first meaning)."""
    start = section.find("{{Ü-Tabelle")
    if start < 0:
        return []
    table = section[start:]
    following = table.find("{{Ü-Tabelle", 1)
    if following > 0:
        table = table[:following]
    line = re.search(r"^\*\{\{" + lang + r"(?:\|[^}]*)?\}\}[^:\n]*:(.*)$", table, re.M)
    if not line:
        return []
    words = []
    for match in re.finditer(r"\{\{Ü[a-z0-9?]*\|" + lang + r"\|([^|}]+)", line.group(1)):
        word = match.group(1).strip()
        if word and word not in words:
            words.append(word)
    return words[:limit]


def clean_markup(text: str) -> str:
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"\{\{[^}]*\}\}", "", text)
    text = text.replace("'''", "").replace("''", "")
    text = re.sub(r"<[^>]+>", "", text)
    return re.sub(r"\s+", " ", text).strip()


def example_sentence(section: str) -> str | None:
    """A short, self-made example for the first meaning (quotations with sources are skipped)."""
    match = re.search(r"\{\{Beispiele\}\}\n(.*?)(?:\n\n|\n\{\{)", section, re.S)
    if not match:
        return None
    for line in match.group(1).split("\n"):
        if not line.startswith(":[1]") or "<ref" in line:
            continue
        sentence = clean_markup(line[4:])
        if any(mark in sentence for mark in "„“\"…[]") or not 8 <= len(sentence) <= 80:
            continue
        if sentence[-1] in ".!?":
            return sentence
    return None


def lookup_title(word: str) -> str:
    """Wiktionary page for a headword: 'sich freuen' is listed under 'freuen'."""
    return word.removeprefix("sich ")


def add_reflexive_pronouns(forms: dict[str, str]) -> dict[str, str]:
    """'freue' -> 'freue mich', 'ziehe an' -> 'ziehe mich an' (pronoun after the finite verb)."""
    result = {}
    for person, form in forms.items():
        verb, _, rest = form.partition(" ")
        result[person] = " ".join(part for part in (verb, REFLEXIVE[person], rest) if part)
    return result


def verb_forms(word: str, params: dict[str, str], reflexive: bool = False) -> dict | None:
    ich, du, er = (first(params, f"Präsens_{p}") for p in ("ich", "du", "er, sie, es"))
    praeteritum = first(params, "Präteritum_ich")
    partizip = first(params, "Partizip II")
    auxiliary = first(params, "Hilfsverb")
    if not all([ich, du, er, praeteritum, partizip, auxiliary]):
        return None

    prefix = ich.split(" ")[-1] if " " in ich else None
    base = word[len(prefix) :] if prefix and word.startswith(prefix) else word

    if base == "sein":
        wir, ihr = "sind", "seid"
    else:
        stem = base[:-2] if base.endswith("en") else base[:-1]
        needs_e = stem.endswith(("d", "t")) or re.search(r"[^aeiouäöülrmnh][mn]$", stem)
        wir, ihr = base, stem + ("et" if needs_e else "t")

    suffix = f" {prefix}" if prefix else ""
    forms = {
        "ich": ich,
        "du": du,
        "er": er,
        "wir": wir + suffix,
        "ihr": ihr + suffix,
        "sie": wir + suffix,
    }
    if reflexive:
        forms = add_reflexive_pronouns(forms)
    result = {
        "auxiliary": "sein" if auxiliary.startswith("sein") else "haben",
        "praesens": forms,
        "praeteritum": praeteritum,
        "partizip2": partizip,
    }
    if prefix:
        result = {"separablePrefix": prefix, **result}
    if reflexive:
        result = {"reflexive": True, **result}
    return result


def full_participle(german: str, word: str) -> str | None:
    """Modal verbs list the substitute infinitive ('können') first; find the real participle ('gekonnt')."""
    for match in re.finditer(r"^\|Partizip II=(.+)$", german, re.M):
        value = match.group(1).strip()
        if value != word:
            return value
    return None


def parse_entry(word: str, pos: str, topic: str, level: str, wikitext: str) -> tuple[dict | None, str]:
    """Return (entry, problem). ``entry`` is None when the page could not be used."""
    german = german_section(wikitext)
    section = word_class_section(german, pos)
    if not section:
        return None, f"no German {pos} section"

    entry: dict = {"word": word}
    if pos == "noun":
        params = template_params(section, "Deutsch Substantiv Übersicht")
        genus = first(params, "Genus", "Genus 1")
        singular = params.get("Nominativ Singular", params.get("Nominativ Singular 1", ""))
        plural = first(params, "Nominativ Plural", "Nominativ Plural 1", "Nominativ Plural 2")
        if genus == "0" or singular.strip() in ("—", "-"):
            entry.update(article="die", plural=None, pluralOnly=True)
        elif genus in GENUS:
            entry.update(article=GENUS[genus], plural=plural)
        else:
            return None, f"unknown gender {genus!r}"

    entry.update(partOfSpeech=pos, level=level, topic=topic)

    english = translations(section, "en", 3)
    bengali = translations(section, "bn", 2)
    meanings = {}
    if bengali:
        meanings["bn"] = ", ".join(bengali)
    if english:
        meanings["en"] = ", ".join(english)
    entry["meanings"] = meanings

    example = example_sentence(section)
    if example:
        entry["examples"] = [{"de": example}]

    if pos == "verb":
        title = lookup_title(word)
        forms = verb_forms(title, template_params(section, "Deutsch Verb Übersicht"), title != word)
        if not forms:
            return None, "verb forms incomplete"
        if forms["partizip2"] == title:
            forms["partizip2"] = full_participle(german, title) or title
        entry["verb"] = forms

    entry["source"] = {
        "name": "Wiktionary",
        "url": PAGE_URL + urllib.parse.quote(lookup_title(word)),
        "license": "CC BY-SA 4.0",
    }
    return entry, ""


# --------------------------------------------------------------------------- main


def slug(topic: str) -> str:
    table = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss", " ": "-"})
    return topic.lower().translate(table)


def apply_curated(entry: dict, curated: dict) -> None:
    """Fill or replace values with curated ones and list what we changed in ``needsReview``.

    Supported keys: bn, en, article, plural (null = no plural), verb (forms to replace),
    examples ([] = drop Wiktionary's).
    English glosses are corrected silently; everything else is flagged for an editor.
    """
    extra = curated.get(entry["word"], {})
    review = []
    if "bn" in extra and entry["meanings"].get("bn") != extra["bn"]:
        entry["meanings"]["bn"] = extra["bn"]
        review.append("meanings.bn")
    if "en" in extra:
        entry["meanings"]["en"] = extra["en"]
    for key in ("article", "plural"):
        if key in extra and entry.get(key) != extra[key]:
            entry[key] = extra[key]
            review.append(key)
    if "verb" in extra and "verb" in entry:
        entry["verb"].update(extra["verb"])
        review.append("verb")
    if "examples" in extra:
        if extra["examples"]:
            entry["examples"] = extra["examples"]
            review.append("examples")
        else:
            entry.pop("examples", None)
    if review:
        entry["needsReview"] = review
    entry["meanings"] = {k: entry["meanings"][k] for k in ("bn", "en") if k in entry["meanings"]}
    # Keep a stable key order matching the schema.
    order = ["word", "article", "plural", "pluralOnly", "partOfSpeech", "level", "topic", "meanings",
             "examples", "verb", "source", "needsReview"]
    reordered = {k: entry[k] for k in order if k in entry}
    entry.clear()
    entry.update(reordered)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--level", default="A1")
    args = parser.parse_args()
    level = args.level.upper()

    headwords = json.loads((HERE / f"{level.lower()}_headwords.json").read_text(encoding="utf-8"))
    curated_path = HERE / f"curated_{level.lower()}.json"
    curated = json.loads(curated_path.read_text(encoding="utf-8")) if curated_path.exists() else {}
    curated.pop("_comment", None)

    wanted = [
        (word, pos, topic)
        for topic, groups in headwords.items()
        if not topic.startswith("_")
        for pos, words in groups.items()
        for word in words
    ]
    print(f"{level}: {len(wanted)} headwords", file=sys.stderr)
    pages = fetch_wikitext(sorted({lookup_title(w) for w, _, _ in wanted}))

    by_topic: dict[str, list[dict]] = {}
    problems = []
    for word, pos, topic in wanted:
        text = pages.get(lookup_title(word))
        entry, problem = parse_entry(word, pos, topic, level, text) if text else (None, "page missing")
        if not entry:
            problems.append(f"{word} ({pos}): {problem}")
            continue
        apply_curated(entry, curated)
        if "bn" not in entry["meanings"]:
            problems.append(f"{word} ({pos}): no Bengali meaning")
            continue
        by_topic.setdefault(topic, []).append(entry)

    out_dir = REPO / "content-samples" / "vocabulary" / level
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.json"):
        old.unlink()
    for topic, entries in by_topic.items():
        path = out_dir / f"{slug(topic)}.json"
        path.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    combined = [entry for entries in by_topic.values() for entry in entries]
    web_file = REPO / "web" / "apps" / "learner" / "public" / "data" / "vocabulary" / f"{level}.json"
    web_file.parent.mkdir(parents=True, exist_ok=True)
    web_file.write_text(json.dumps(combined, ensure_ascii=False) + "\n", encoding="utf-8")

    curated_bn = sum(1 for e in combined if "meanings.bn" in e.get("needsReview", []))
    flagged = sum(1 for e in combined if "needsReview" in e)
    print(
        f"\nWrote {len(combined)} entries in {len(by_topic)} topics: "
        f"{len(combined) - curated_bn} Bengali meanings from Wiktionary, {curated_bn} curated; "
        f"{flagged} entries flagged for review.",
        file=sys.stderr,
    )
    if problems:
        print(f"Skipped {len(problems)}:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
