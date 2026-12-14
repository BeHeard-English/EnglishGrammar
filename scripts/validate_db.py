#!/usr/bin/env python3
"""
Be Heard Grammar Question Bank (v2) — Technical QA Validator.

STRICTLY VALIDATION ONLY: this script NEVER generates, mutates, or auto-fills
questions. All questions must be hand-authored directly in JSON according to
docs/AUTHORING_GUIDE.md.

Usage examples:
  python3 scripts/validate_db.py --progress
  python3 scripts/validate_db.py --topic present_simple --strict --report
  python3 scripts/validate_db.py --all --strict --report
  python3 scripts/validate_db.py --topic word_type --sample 10 --seed 42
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Constants & Inlined Schema v2 Contract loaded from scripts/topics_registry.json
# ---------------------------------------------------------------------------

REGISTRY_PATH = Path(__file__).resolve().parent / "topics_registry.json"


def _load_registry(registry_path: Path = REGISTRY_PATH) -> dict[str, Any]:
    if not registry_path.is_file():
        raise FileNotFoundError(f"Missing topics registry: {registry_path}")
    reg = json.loads(registry_path.read_text(encoding="utf-8"))
    if not isinstance(reg, dict) or not isinstance(reg.get("topics"), list):
        raise ValueError(f"Invalid topics registry format in {registry_path}")
    return reg


_REGISTRY = _load_registry()
SCHEMA_VERSION = int(_REGISTRY.get("schemaVersion", 2))

TOPIC_PREFIXES: dict[str, str] = {
    t["id"]: t["prefix"] for t in _REGISTRY["topics"]
}
LEGACY_TOPICS: frozenset[str] = frozenset(
    t["id"] for t in _REGISTRY["topics"] if t.get("legacy") is True
)
DRAFT_TOPICS: frozenset[str] = frozenset(
    t["id"] for t in _REGISTRY["topics"] if t.get("status", "published") == "draft"
)

TOPICS: list[str] = list(TOPIC_PREFIXES.keys())
MODES: list[str] = [m["id"] for m in _REGISTRY["modes"]]
CONTEXTS: list[str] = [c["id"] for c in _REGISTRY["contexts"]]
CONTEXT_SET = set(CONTEXTS)
DIFFICULTIES = ("easy", "medium", "hard")
DIFFICULTY_SET = set(DIFFICULTIES)
ALLOWED_SOURCES = {"curated", "authored", "manual"}
ANSWER_LETTERS = ("A", "B", "C", "D")
ANSWER_LETTER_SET = set(ANSWER_LETTERS)

COMMON_REQUIRED = {
    "id",
    "type",
    "tag",
    "subskill",
    "context",
    "difficulty",
    "source",
    "exp",
    "trans",
}
COMMON_OPTIONAL = {"tip", "patternId", "conceptId"}
MODE_REQUIRED_KEYS: dict[str, set[str]] = {
    "mc": {"q", "opts", "a"},
    "order": {"tokens", "a"},
    "fill": {"q", "hint", "a"},
    "error": {"q", "opts", "a", "correction", "correctedSentence"},
}
MODE_ALLOWED_KEYS: dict[str, set[str]] = {
    "mc": COMMON_REQUIRED | COMMON_OPTIONAL | {"q", "opts", "a", "optHints"},
    "order": COMMON_REQUIRED | COMMON_OPTIONAL | {"tokens", "a", "altAnswers"},
    "fill": COMMON_REQUIRED | COMMON_OPTIONAL | {"q", "hint", "posHint", "a", "altAnswers"},
    "error": COMMON_REQUIRED | COMMON_OPTIONAL | {"q", "opts", "a", "correction", "correctedSentence"},
}
WRAPPER_REQUIRED = {"topic", "mode", "schemaVersion", "items"}

EPS = 1e-9

# ---------------------------------------------------------------------------
# Regexes & Linguistic Dictionaries
# ---------------------------------------------------------------------------

RE_ID_BASE = re.compile(r"\A[a-z0-9_]+\Z")
RE_SNAKE_CASE = re.compile(r"\A[a-z][a-z0-9]*(?:_[a-z0-9]+)*\Z")
RE_LONG_BLANK = re.compile(r"_{5,}")
RE_ODD_BLANK = re.compile(r"(?<!_)___(?!_)")
RE_DIALOGUE_A = re.compile(r"(?m)^\s*A:\s*\S")
RE_DIALOGUE_B = re.compile(r"(?m)^\s*B:\s*\S")
RE_ERROR_MARKER = re.compile(r"\[([A-Z]):([^\]]*)\]")
RE_LEAKED_POS = re.compile(
    r"\(\s*(?:n|v|adj|adv|noun|verb|adjective|adverb|prep|preposition|conj|conjunction|pron|pronoun|det|determiner)\.?\s*\)",
    re.IGNORECASE,
)
RE_META_OPTION = re.compile(
    r"^(?:"
    r"(?:all|none)\s+of\s+the\s+above"
    r"|(?:all|none)\s+(?:are|is)\s+(?:correct|right|true|wrong)"
    r"|(?:both|either|neither)\s+[A-Da-d]\s+(?:and|or|nor)\s+[A-Da-d](?:\s+(?:are|is)\s+correct)?"
    r"|[A-D](?:\s*,\s*[A-D])*\s+(?:and|or|&|/)\s+[A-D]"
    r"|[A-D]\s*/\s*[A-D]"
    r"|no\s+error"
    r")\.?$"
)
RE_META_OPTION_CI = re.compile(
    r"^(?:all|none)\s+of\s+the\s+above\.?$|"
    r"^(?:all|none)\s+(?:are|is)\s+(?:correct|right|true|wrong)\.?$|"
    r"^(?:both|either|neither)\s+[a-d]\s+(?:and|or|nor)\s+[a-d](?:\s+(?:are|is)\s+correct)?\.?$|"
    r"^no\s+error\.?$",
    re.IGNORECASE,
)

# Full Vietnamese diacritic character set
VI_DIACRITIC_CHARS = (
    "àáảãạăằắẳẵặâầấẩẫậ"
    "èéẻẽẹêềếểễệ"
    "ìíỉĩị"
    "òóỏõọôồốổỗộơờớởỡợ"
    "ùúủũụưừứửữự"
    "ỳýỷỹỵđ"
    "ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬ"
    "ÈÉẺẼẸÊỀẾỂỄỆ"
    "ÌÍỈĨỊ"
    "ÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢ"
    "ÙÚỦŨỤƯỪỨỬỮỰ"
    "ỲÝỶỸỴĐ"
)
RE_VI_DIACRITIC = re.compile(f"[{VI_DIACRITIC_CHARS}]")

# Standard English loanwords with accents that should not be flagged as Vietnamese
ENGLISH_ACCENTED_LOANWORDS = {
    "café", "cafés", "résumé", "résumés", "naïve", "fiancé", "fiancée",
    "cliché", "clichés", "entrée", "entrées", "sauté", "sautéed", "déjà",
    "protégé", "touché", "façade", "jalapeño", "jalapeños", "piñata",
    "soiree", "soirée", "crème", "brûlée", "latte", "château",
}

RE_BRACES = re.compile(r"\{[^{}]*\}")
RE_CODE_ARTIFACT = re.compile(r"\b(?:undefined|null|NaN|TODO|FIXME|TBD)\b")
RE_MID_NONE = re.compile(
    r"(?<=[a-z,;])\s+None\b"
    r"|^None$"
)
RE_DOUBLE_SPACE = re.compile(r" {2,}")
RE_SPACE_BEFORE_PUNCT = re.compile(r"[ \t]+[.,?!]")
RE_DOUBLE_WORD = re.compile(r"\b([A-Za-z]+(?:'[A-Za-z]+)?)[ \t]+\1\b", re.IGNORECASE)
DOUBLE_WORD_WHITELIST = {("had", "had"), ("bye", "bye")}

RE_SLANG = re.compile(r"\b(?:gonna|wanna|gotta|ain't|dunno)\b", re.IGNORECASE)
RE_OUTDATED_UK = re.compile(
    r"\b(?:stewardess(?:es)?|lorry|lorries|petrol|rubbish|crisps|"
    r"trainers|trousers|waistcoat(?:s)?|fortnight(?:s)?|"
    r"cinema(?:s)?|mobile\s+phone(?:s)?)\b",
    re.IGNORECASE,
)

# Phonetic a/an check
RE_ARTICLE_PAIR = re.compile(r"(?<![A-Za-z'\"])(\b[Aa]n?)[ \t]+([A-Za-z][A-Za-z0-9'.-]*)")
ARTICLE_PRECEDE_SKIP = {
    "a", "an", "the", "grade", "plan", "option", "choice", "vitamin", "type",
    "group", "part", "section", "room", "gate", "building", "terminal", "exit",
    "column", "row", "line", "track", "platform", "size", "class", "level",
    "team", "band", "unit", "lot", "zone", "block", "tier", "phase", "appendix",
    "figure", "table", "model", "series", "version", "letter", "answer", "slot",
    "speaker", "person", "student",
}
ARTICLE_NEXT_SKIP = {"or", "and", "to", "is", "was", "in", "on", "of", "for", "at", "with", "vs"}

AN_EXCEPTIONS_LOWER = {
    "hour", "hours", "hourly", "hourglass",
    "honest", "honestly", "honesty",
    "honor", "honors", "honorable", "honorary", "honored",
    "honour", "honours", "honourable", "honourary", "honoured",
    "heir", "heirs", "heiress", "heirloom", "heirlooms",
    "x-ray", "x-rays", "xray", "xrays",
}
AN_ACRONYMS_UPPER = {
    "MBA", "MP3", "MP4", "MRI", "NGO", "FBI", "SOS", "X-RAY",
    "HR", "IT", "HTML", "HTTP", "HTTPS", "SUV", "ATM", "RSVP",
    "NBA", "NFL", "MIT", "LLC", "SMS", "LED", "LCD", "MC", "MD",
    "MA", "MS", "HBO", "ESPN", "FDA", "IRS", "ISP", "IMF",
    "LA", "NYC", "SF", "SAT", "ACT", "ICU", "ER", "HD", "SSD",
    "HDD", "NFC", "LAPD", "NYPD", "NPR", "RPM", "SPF", "STD",
    "MB", "M.B.A", "F.B.I", "R.S.V.P", "S.O.S",
}
A_EXCEPTIONS_LOWER = {
    "university", "universities",
    "uniform", "uniforms", "uniformed", "uniformly",
    "unit", "units", "united",
    "union", "unions",
    "unique", "uniquely",
    "user", "users",
    "useful", "usefully", "usefulness",
    "useless", "uselessly",
    "usual", "usually",
    "utensil", "utensils",
    "utility", "utilities",
    "use", "used", "usage", "usable",
    "unanimous", "unanimously", "unicorn", "unicorns", "unicycle",
    "universe", "universal", "universally", "uranium", "utopia", "utopian",
    "european", "europeans", "euro", "euros", "eulogy", "euphemism", "eucalyptus", "euphoric",
    "one", "once", "one-way", "one-time", "one-hour", "one-day", "one-week",
    "one-month", "one-year", "one-bedroom", "one-on-one", "one-off", "one-page",
    "ukulele", "ukuleles",
    "utah", "ukraine", "ukrainian", "uruguay", "uganda", "ugandan", "uzbekistan",
    "youtube", "youtuber", "yelp", "yoga", "yogurt", "youth", "year", "yellow", "yard",
}
A_ACRONYMS_UPPER = {
    "UFO", "UK", "US", "USA", "USB", "URL", "UV", "UN",
    "UNESCO", "UNICEF", "UPS", "UCLA", "UI", "UX", "UAE",
    "U.S", "U.K", "U.N", "U.F.O", "U.S.A",
}
BOTH_ARTICLE_OK = {
    "herb", "herbs", "herbal",
    "historic", "historical",
    "hotel", "humble", "homage",
    "faq", "sql", "gif",
}
# Single-letter sounds when spoken as a letter name (e.g., "an A", "an F", "a B")
VOWEL_SOUND_LETTERS = set("AEFHILMNORSX")

# Order token capitalization & abbreviation whitelists
ORDER_ABBREVIATIONS = {
    "mr.", "mrs.", "ms.", "dr.", "prof.", "st.", "jr.", "sr.",
    "a.m.", "p.m.", "u.s.", "u.k.", "u.s.a.", "mt.",
}
ALWAYS_CAP_PRONOUNS = {"I", "I'm", "I'd", "I've", "I'll"}
KNOWN_MIXED_CASE = {
    "iPhone", "iPhones", "iPad", "iPads", "iMac", "MacBook", "AirPods",
    "YouTube", "YouTuber", "LinkedIn", "TikTok", "Wi-Fi", "PowerPoint",
    "ChatGPT", "WhatsApp", "GitHub", "PlayStation", "eBay", "FedEx",
    "McDonald's", "PhD", "COVID-19", "iOS", "macOS", "JavaScript", "TypeScript",
}
KNOWN_INTERJECTIONS = {
    "Shh!", "Hey!", "Wow!", "Look!", "Listen!", "Wait!", "Oops!", "Oh!",
    "Whoa!", "Hurry!", "Quick!", "Stop!", "Careful!", "Quiet!", "Please!",
    "Watch!", "Awesome!", "Great!", "Hello!", "Hi!", "Bye!", "Ouch!",
    "Yay!", "Nice!", "Sorry!", "Thanks!", "Cheers!", "Welcome!", "Bravo!",
}
KNOWN_PROPER_NOUNS = {
    # Days & months & holidays
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
    "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays",
    "January", "February", "March", "April", "May", "June", "July", "August",
    "September", "October", "November", "December",
    "Christmas", "Thanksgiving", "Halloween", "Easter", "Tet", "Valentine's",
    "Independence", "Memorial", "Labor",
    # Titles & family used as names
    "Mr.", "Mrs.", "Ms.", "Dr.", "Prof.", "Mom", "Dad", "Grandma", "Grandpa",
    "Uncle", "Aunt", "Coach", "Professor", "President",
    # Languages, nationalities, countries, cities, landmarks, planets
    "English", "Vietnamese", "French", "Spanish", "Japanese", "Korean", "Chinese",
    "German", "Italian", "Thai", "Portuguese", "Arabic", "Russian", "American",
    "British", "Canadian", "Australian", "Mexican", "Indian", "European", "Asian",
    "America", "Vietnam", "Japan", "Korea", "China", "France", "Spain", "Germany",
    "Italy", "Thailand", "Singapore", "Canada", "Australia", "Mexico", "Brazil",
    "Russia", "India", "England", "London", "Paris", "Tokyo", "Seoul", "Bangkok",
    "Sydney", "Toronto", "Hanoi", "Saigon", "Hue", "Dalat", "Chicago", "Seattle",
    "Boston", "Austin", "Miami", "Denver", "Portland", "Atlanta", "Dallas",
    "Houston", "Phoenix", "Orlando", "Hawaii", "California", "Texas", "Florida",
    "Manhattan", "Brooklyn", "Hollywood", "Asia", "Europe", "Africa", "Antarctica",
    "Earth", "Mars", "Venus", "Mercury", "Jupiter", "Saturn", "Everest", "Amazon",
    "Nile", "Pacific", "Atlantic", "Sahara", "Math", "History", "Biology",
    # Brands & platforms
    "Zoom", "Google", "Netflix", "Spotify", "Apple", "Samsung", "Starbucks",
    "Uber", "Lyft", "Grab", "Shopee", "Zalo", "Facebook", "Instagram", "Slack",
    "Teams", "Excel", "Word", "Notion", "Honda", "Toyota", "Tesla", "Ford",
    "Nike", "Adidas", "IKEA", "Costco", "Target", "Walmart", "Trader",
    "Shakespeare", "Mozart", "Einstein", "Edison", "Picasso",
    # Common English & Vietnamese first names
    "Tom", "Ben", "Sam", "Max", "Leo", "Dan", "Bob", "Tim", "Joe", "Jim", "Ken",
    "Alex", "Adam", "Jake", "Jack", "John", "Mark", "Mike", "Matt", "Nick", "Paul",
    "Ryan", "Luke", "Liam", "Noah", "Owen", "Eric", "Evan", "Sean", "Kyle", "Cole",
    "David", "Kevin", "Brian", "Jason", "Chris", "Peter", "James", "Henry", "Lucas",
    "Daniel", "Andrew", "Robert", "Thomas", "Michael", "William", "Ethan", "Mason",
    "Logan", "Jacob", "Tyler", "Dylan", "Carlos", "Diego", "Marco", "Mateo",
    "Anna", "Emma", "Ella", "Lily", "Lucy", "Maya", "Nora", "Sara", "Sarah", "Kate",
    "Lisa", "Amy", "Mia", "Zoe", "Chloe", "Emily", "Grace", "Hannah", "Rachel",
    "Megan", "Laura", "Julia", "Olivia", "Sophia", "Claire", "Ashley", "Lauren",
    "Taylor", "Jordan", "Morgan", "Jessica", "Jennifer", "Amanda", "Nicole",
    "Maria", "Sofia", "Elena", "Nina", "Rosa", "Jane", "Mary", "Kelly", "Jenny",
    "Katie", "Molly", "Alice", "Ruby", "Eva", "Leah", "Kim", "Lee", "Park", "Chen",
    "Smith", "Brown", "Jones", "Davis", "Clark", "Green", "Nguyen", "Tran",
    "Minh", "Linh", "Lan", "Mai", "Nam", "Anh", "Hoa", "Huy", "Khoa", "Long",
    "Trang", "Thao", "Tuan", "Duc", "Dung", "Quang", "Phong", "Nga", "Vy", "Nhi",
    "Phuc", "Hung", "Binh", "Khanh", "Hanh", "Ngoc", "Chi", "Ha", "My", "Tam",
    "Kien", "Son", "Trung", "Hieu", "Yen", "Huong", "Thu", "Quynh",
    # Common two-word proper nouns parts
    "New", "York", "San", "Francisco", "Los", "Angeles", "Las", "Vegas",
    "Ho", "Chi", "Da", "Nang", "Nha", "Phu", "Quoc", "Ha", "Hoi", "An",
    "Mount", "Lake", "River", "Central", "Grand", "Golden", "Statue", "South", "North",
    "West", "East", "United", "States", "Kingdom",
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def normalize_apostrophes(text: str) -> str:
    return text.replace("\u2019", "'").replace("\u2018", "'").replace("`", "'")


def normalize_sentence(text: str) -> str:
    s = normalize_apostrophes(text).strip().lower()
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\s+([.,?!;:])", r"\1", s)
    return s


def strip_loanwords(text: str) -> str:
    def repl(match: re.Match[str]) -> str:
        w = match.group(0)
        return "" if w.lower() in ENGLISH_ACCENTED_LOANWORDS else w
    return re.sub(r"[^\W\d_]+", repl, text, flags=re.UNICODE)


def has_vietnamese_diacritics(text: str) -> bool:
    return bool(RE_VI_DIACRITIC.search(text))


def has_disallowed_vi_diacritics(text: str) -> list[str]:
    cleaned = strip_loanwords(text)
    return sorted(set(RE_VI_DIACRITIC.findall(cleaned)))


def is_mini_dialogue(q: str) -> bool:
    return "\n" in q and bool(RE_DIALOGUE_A.search(q)) and bool(RE_DIALOGUE_B.search(q))


def tokenize_for_multiset(parts: list[str]) -> list[str]:
    """
    Build a canonical sorted multiset of words (plus standalone '?' and '!')
    from either `tokens` or `answer.split()`.
    Handles interjections like 'Shh!', plural possessives like "teachers'",
    times like '8:00', contractions like "I'd", and outer commas/periods/quotes.
    """
    out: list[str] = []
    for raw in parts:
        w = normalize_apostrophes(raw.strip())
        if not w:
            continue
        if w in ("?", "!"):
            out.append(w)
            continue
        w = w.strip('.,;:"\u201c\u201d()[]')
        trailing_marks: list[str] = []
        while w and w[-1] in ("?", "!"):
            trailing_marks.append(w[-1])
            w = w[:-1].strip('.,;:"\u201c\u201d()[]')
        if len(w) >= 2 and w.startswith("'") and w.endswith("'"):
            w = w[1:-1]
        if w:
            out.append(w.lower())
        out.extend(reversed(trailing_marks))
    return sorted(out)


def expected_article(next_raw: str) -> str | None:
    """Return 'a', 'an', or None (ambiguous/skip) for the word following a/an."""
    token = normalize_apostrophes(next_raw).strip(".,;:'\"()[]?!")
    if not token or not token[0].isalpha():
        return None
    low = token.lower()
    if low in ARTICLE_NEXT_SKIP or low in BOTH_ARTICLE_OK:
        return None
    # Strip possessive 's for lookup
    base_low = low[:-2] if low.endswith("'s") and len(low) > 2 else low
    base_raw = token[:-2] if token.lower().endswith("'s") and len(token) > 2 else token
    base_nodot_upper = base_raw.rstrip(".").upper()

    if base_low in BOTH_ARTICLE_OK:
        return None

    # Exact case-sensitive acronym checks (avoids confusing "IT" with "it", "US" with "us")
    is_acronym_like = (
        base_raw.isupper()
        or ("." in base_raw and base_raw.replace(".", "").isupper())
        or (base_raw[:2].isupper() and any(c.isdigit() or c == "-" for c in base_raw))
    )
    if is_acronym_like:
        if base_nodot_upper in AN_ACRONYMS_UPPER:
            return "an"
        if base_nodot_upper in A_ACRONYMS_UPPER:
            return "a"
        # Single capital letter spoken aloud (e.g. "an A", "an F", "a B")
        if len(base_nodot_upper) == 1 and base_nodot_upper.isalpha():
            return "an" if base_nodot_upper in VOWEL_SOUND_LETTERS else "a"

    # Full word exception checks
    if base_low in AN_EXCEPTIONS_LOWER:
        return "an"
    if base_low in A_EXCEPTIONS_LOWER:
        return "a"
    if base_low.startswith("one-"):
        return "a"

    # Hyphenated compound: check first segment (e.g., "hour-long", "user-friendly", "X-ray", "e-book")
    if "-" in base_raw:
        head_raw = base_raw.split("-", 1)[0]
        head_low = head_raw.lower()
        if head_low in BOTH_ARTICLE_OK:
            return None
        if head_raw.isupper() and len(head_raw) == 1:
            return "an" if head_raw in VOWEL_SOUND_LETTERS else "a"
        if head_raw.isupper() and head_raw in AN_ACRONYMS_UPPER:
            return "an"
        if head_raw.isupper() and head_raw in A_ACRONYMS_UPPER:
            return "a"
        if head_low in AN_EXCEPTIONS_LOWER:
            return "an"
        if head_low in A_EXCEPTIONS_LOWER:
            return "a"
        if head_low in ("e", "i", "o", "a", "u"):
            # e-mail, e-bike, e-ticket -> an; u-turn -> a
            return "a" if head_low == "u" else "an"
        if len(head_low) == 1 and head_low.isalpha():
            return "an" if head_low.upper() in VOWEL_SOUND_LETTERS else "a"

    # Handle plural acronyms like "NGOs", "MP3s", "SUVs", "UFOs", "URLs", "USBs", "MBAs"
    if base_raw.endswith("s") and len(base_raw) >= 3 and base_raw[:-1].isupper():
        stem = base_raw[:-1]
        if stem in AN_ACRONYMS_UPPER:
            return "an"
        if stem in A_ACRONYMS_UPPER:
            return "a"

    # Skip unknown all-caps acronyms (e.g. "SQL", "YAML") to avoid wrong phonetic guesses
    if is_acronym_like and len(base_nodot_upper) >= 2:
        return None

    # Default vowel/consonant rule
    return "an" if base_low[0] in "aeiou" else "a"


def check_a_an(text: str) -> list[str]:
    issues: list[str] = []
    for line in text.splitlines():
        for m in RE_ARTICLE_PAIR.finditer(line):
            art = m.group(1)
            nxt = m.group(2)
            # Check preceding context before evaluating a/an
            before = line[: m.start(1)].rstrip()
            if art == "An" and before:
                # Ignore mid-sentence capitalized "An" (e.g. "Hoi An last month",
                # "Trang An", "Nghe An", "Long An", "Phu An", "Vinh An", or name "An").
                # Still enforce "An" at line/sentence/dialogue/clause starts.
                before_unquoted = before.rstrip("\"'”’)]")
                if not (
                    before.endswith((":", "(", "\u2014", "\u2013"))
                    or before_unquoted.endswith((".", "?", "!"))
                ):
                    continue
            if before:
                prev_m = re.search(r"([A-Za-z]+)$", before)
                if prev_m and prev_m.group(1).lower() in ARTICLE_PRECEDE_SKIP:
                    if art == "A":
                        continue
                # Skip quoted letter like 'a' or "a"
                if before.endswith(("'", '"')):
                    continue
            exp_art = expected_article(nxt)
            if exp_art is not None and art.lower() != exp_art:
                issues.append(f"'{art} {nxt}' -> expected '{exp_art} {nxt}'")
    return issues


def check_english_lint(
    label: str,
    text: str,
    *,
    check_articles: bool = False,
    check_double_words: bool = False,
    check_space_punct: bool = True,
    errors: list[str],
    warnings: list[str],
) -> None:
    vi_chars = has_disallowed_vi_diacritics(text)
    if vi_chars:
        errors.append(f"{label}: contains Vietnamese diacritic(s) {''.join(vi_chars)!r}")

    if RE_BRACES.search(text):
        errors.append(f"{label}: leftover placeholder braces '{{...}}' in {text!r}")

    code_m = RE_CODE_ARTIFACT.search(text)
    if code_m:
        errors.append(f"{label}: leftover code artifact {code_m.group(0)!r}")

    if RE_MID_NONE.search(text.strip()):
        errors.append(f"{label}: suspicious leftover 'None' in {text!r}")

    for line in text.splitlines():
        if RE_DOUBLE_SPACE.search(line):
            errors.append(f"{label}: contains double space in line {line!r}")
        if check_space_punct and RE_SPACE_BEFORE_PUNCT.search(line):
            errors.append(f"{label}: stray space before punctuation in line {line!r}")
        if check_double_words:
            for dm in RE_DOUBLE_WORD.finditer(line):
                pair = (dm.group(1).lower(), dm.group(1).lower())
                if pair not in DOUBLE_WORD_WHITELIST:
                    errors.append(f"{label}: repeated word '{dm.group(0)}' in line {line!r}")

    slang_m = RE_SLANG.search(text)
    if slang_m:
        errors.append(
            f"{label}: slang spelling {slang_m.group(0)!r} forbidden in English fields (mention in 'tip' only)"
        )

    for uk_m in RE_OUTDATED_UK.finditer(text):
        warnings.append(f"{label}: outdated/British term {uk_m.group(0)!r} (prefer American English)")

    if check_articles:
        for issue in check_a_an(text):
            errors.append(f"{label}: a/an mismatch {issue}")


def check_vietnamese_field(
    label: str,
    text: str,
    min_len: int,
    errors: list[str],
) -> None:
    stripped = text.strip()
    if len(stripped) < min_len:
        errors.append(f"{label}: too short ({len(stripped)} chars, min {min_len})")
    if not has_vietnamese_diacritics(stripped):
        errors.append(f"{label}: missing Vietnamese diacritics")
    if RE_BRACES.search(stripped):
        errors.append(f"{label}: leftover placeholder braces '{{...}}'")
    code_m = RE_CODE_ARTIFACT.search(stripped)
    if code_m:
        errors.append(f"{label}: leftover code artifact {code_m.group(0)!r}")
    for line in stripped.splitlines():
        if RE_DOUBLE_SPACE.search(line):
            errors.append(f"{label}: contains double space")


def build_error_substitution(q: str, answer_letter: str, correction: str) -> str:
    def repl(match: re.Match[str]) -> str:
        letter, inner = match.group(1), match.group(2)
        return correction if letter == answer_letter else inner

    substituted = RE_ERROR_MARKER.sub(repl, q)
    substituted = re.sub(r"[ \t]+([.,?!;:])", r"\1", substituted)
    substituted = re.sub(r" {2,}", " ", substituted).strip()
    return substituted


def normalize_punct_spaces(text: str) -> str:
    s = re.sub(r"[ \t]+([.,?!;:])", r"\1", text)
    s = re.sub(r" {2,}", " ", s).strip()
    return s


def is_allowed_capitalized_order_token(tok: str, answer: str) -> bool:
    if tok in ALWAYS_CAP_PRONOUNS or tok in KNOWN_MIXED_CASE or tok in KNOWN_INTERJECTIONS:
        return True
    # All-caps acronym (e.g. TV, AM, PM, USB, USA, AI, OK, U.S.)
    alpha_only = re.sub(r"[^A-Za-z]", "", tok)
    if len(alpha_only) >= 2 and alpha_only.isupper():
        return True
    # Strip trailing possessive 's / ' or trailing ! for lookup
    clean = normalize_apostrophes(tok).strip(".,;:'\"()[]?!")
    base = clean[:-2] if clean.endswith("'s") and len(clean) > 2 else clean
    base = base.rstrip("'")
    if tok in KNOWN_PROPER_NOUNS or clean in KNOWN_PROPER_NOUNS or base in KNOWN_PROPER_NOUNS:
        return True
    # Check if capitalized mid-sentence inside `answer` (not immediately after sentence boundary)
    words = answer.strip().split()
    for idx, aw in enumerate(words):
        if idx == 0:
            continue
        prev = words[idx - 1].rstrip("\"'”’)]")
        if prev.endswith((".", "!", "?")):
            continue
        aw_clean = normalize_apostrophes(aw).strip(".,;:'\"()[]?!")
        if aw_clean == clean and any(c.isupper() for c in aw_clean):
            return True
    return False


# ---------------------------------------------------------------------------
# Report Data Structures
# ---------------------------------------------------------------------------

@dataclass
class FileStats:
    topic: str
    mode: str
    path: Path
    exists: bool = False
    count: int = 0
    sources: Counter[str] = field(default_factory=Counter)
    difficulties: Counter[str] = field(default_factory=Counter)
    contexts: Counter[str] = field(default_factory=Counter)
    subskills: Counter[str] = field(default_factory=Counter)
    answers: Counter[str] = field(default_factory=Counter)
    mini_dialogues: int = 0
    tips: int = 0
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    completed_sentences: list[tuple[str, str]] = field(default_factory=list)  # (id, normalized)
    items: list[dict[str, Any]] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Core Validation
# ---------------------------------------------------------------------------

def validate_file(
    topic: str,
    mode: str,
    path: Path,
    *,
    min_count: int,
    strict: bool,
    global_ids: dict[str, str],
    is_draft: bool = False,
    strict_drafts: bool = False,
    check_ratios: bool = False,
) -> FileStats:
    stats = FileStats(topic=topic, mode=mode, path=path)
    rel = f"{topic}/{mode}.json"

    if not path.is_file():
        msg = f"[{rel}] missing file: {path}"
        if strict:
            stats.errors.append(msg)
        else:
            stats.warnings.append(msg)
        return stats

    stats.exists = True

    try:
        raw_text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        stats.errors.append(f"[{rel}] invalid UTF-8 encoding: {exc}")
        return stats

    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        stats.errors.append(f"[{rel}] invalid JSON: {exc}")
        return stats

    if not isinstance(data, dict):
        stats.errors.append(f"[{rel}] root must be a JSON object")
        return stats

    missing_wrap = WRAPPER_REQUIRED - set(data.keys())
    extra_wrap = set(data.keys()) - WRAPPER_REQUIRED
    if missing_wrap:
        stats.errors.append(f"[{rel}] missing wrapper key(s): {sorted(missing_wrap)}")
    if extra_wrap:
        stats.errors.append(f"[{rel}] unexpected wrapper key(s): {sorted(extra_wrap)}")

    if not isinstance(data.get("topic"), str) or data.get("topic") != topic:
        stats.errors.append(f"[{rel}] wrapper topic={data.get('topic')!r} != expected {topic!r}")
    if not isinstance(data.get("mode"), str) or data.get("mode") != mode:
        stats.errors.append(f"[{rel}] wrapper mode={data.get('mode')!r} != expected {mode!r}")
    sv = data.get("schemaVersion")
    if not isinstance(sv, int) or isinstance(sv, bool) or sv != SCHEMA_VERSION:
        stats.errors.append(f"[{rel}] wrapper schemaVersion={sv!r} (must be integer {SCHEMA_VERSION})")

    items = data.get("items")
    if not isinstance(items, list):
        stats.errors.append(f"[{rel}] wrapper 'items' must be a list")
        return stats

    if len(items) == 0:
        stats.count = 0
        if min_count > 0:
            enforce_file_gates = (not is_draft) or strict_drafts
            draft_note = " (draft topic)" if is_draft and not strict_drafts else ""
            msg = f"[{rel}] item count 0 < min_count {min_count}{draft_note}"
            if strict and enforce_file_gates:
                stats.errors.append(msg)
            else:
                stats.warnings.append(msg)
        return stats

    stats.count = len(items)
    prefix = TOPIC_PREFIXES[topic]
    re_id_strict = re.compile(rf"\A{re.escape(prefix)}_{re.escape(mode)}_[0-9]{{4,}}\Z")

    seen_q: dict[str, str] = {}
    seen_order_a: dict[str, str] = {}
    seen_error_corr: dict[str, str] = {}
    seen_completed_local: dict[str, str] = {}

    for idx, item in enumerate(items):
        tag_ref = f"[{rel}#{idx + 1}]"
        if not isinstance(item, dict):
            stats.errors.append(f"{tag_ref} item must be a JSON object")
            continue

        item_id = item.get("id")
        ref = f"[{rel} {item_id}]" if isinstance(item_id, str) and item_id else tag_ref
        item_errs: list[str] = []
        item_warns: list[str] = []

        # Key checks
        allowed = MODE_ALLOWED_KEYS[mode]
        unknown_keys = set(item.keys()) - allowed
        if unknown_keys:
            item_errs.append(f"unexpected field(s): {sorted(unknown_keys)}")

        for req_k in sorted(COMMON_REQUIRED):
            if req_k not in item:
                item_errs.append(f"missing required field '{req_k}'")
        for req_k in sorted(MODE_REQUIRED_KEYS[mode]):
            if req_k not in item:
                item_errs.append(f"{mode}: missing required field '{req_k}'")

        # id
        if isinstance(item_id, str):
            if not RE_ID_BASE.match(item_id):
                item_errs.append(f"id {item_id!r} must match ^[a-z0-9_]+$")
            elif not re_id_strict.match(item_id):
                item_errs.append(f"id {item_id!r} must follow format '{prefix}_{mode}_0001'")
            if item_id in global_ids:
                item_errs.append(f"duplicate id {item_id!r} (already seen in {global_ids[item_id]})")
            else:
                global_ids[item_id] = rel
        elif "id" in item:
            item_errs.append("id must be a string")

        # type & tag
        if "type" in item and (not isinstance(item["type"], str) or item["type"] != mode):
            item_errs.append(f"type={item['type']!r} != file mode {mode!r}")
        if "tag" in item and (not isinstance(item["tag"], str) or item["tag"] != topic):
            item_errs.append(f"tag={item['tag']!r} != file topic {topic!r}")

        # subskill
        subskill = item.get("subskill")
        if "subskill" in item:
            if not isinstance(subskill, str) or not RE_SNAKE_CASE.match(subskill):
                item_errs.append(f"subskill={subskill!r} must be a non-empty snake_case string")
            else:
                stats.subskills[subskill] += 1

        # context
        ctx = item.get("context")
        if "context" in item:
            if not isinstance(ctx, str) or ctx not in CONTEXT_SET:
                item_errs.append(f"context={ctx!r} not in allowed 10 codes")
            else:
                stats.contexts[ctx] += 1

        # difficulty
        diff = item.get("difficulty")
        if "difficulty" in item:
            if not isinstance(diff, str) or diff not in DIFFICULTY_SET:
                item_errs.append(f"difficulty={diff!r} must be easy|medium|hard")
            else:
                stats.difficulties[diff] += 1

        # source
        src = item.get("source")
        if "source" in item:
            if src == "generated":
                item_errs.append("source='generated' is STRICTLY FORBIDDEN (hand-authored items only)")
            elif not isinstance(src, str) or src not in ALLOWED_SOURCES:
                item_errs.append(f"source={src!r} must be curated|authored|manual")
            else:
                stats.sources[src] += 1

        # exp, trans, tip
        exp = item.get("exp")
        if "exp" in item:
            if not isinstance(exp, str):
                item_errs.append("exp must be a string")
            else:
                check_vietnamese_field("exp", exp, 10, item_errs)

        trans = item.get("trans")
        if "trans" in item:
            if not isinstance(trans, str):
                item_errs.append("trans must be a string")
            else:
                check_vietnamese_field("trans", trans, 3, item_errs)

        if "tip" in item:
            tip = item["tip"]
            if not isinstance(tip, str) or not tip.strip():
                item_errs.append("tip must be a non-empty string (omit key when unused)")
            else:
                check_vietnamese_field("tip", tip, 5, item_errs)
                if has_vietnamese_diacritics(tip):
                    stats.tips += 1

        for opt_meta in ("patternId", "conceptId"):
            if opt_meta in item:
                val = item[opt_meta]
                if not isinstance(val, str) or not val.strip():
                    item_errs.append(f"{opt_meta} must be a non-empty string when present")

        # Mode-specific validation
        completed_sentence: str | None = None

        if mode == "mc":
            q = item.get("q")
            opts = item.get("opts")
            ans = item.get("a")

            if "q" in item:
                if not isinstance(q, str) or len(q.strip()) < 5:
                    item_errs.append("mc: 'q' must be a non-empty string (min 5 chars)")
                else:
                    blank_count = q.count("____")
                    if blank_count != 1:
                        item_errs.append(f"mc: 'q' must contain '____' exactly once (found {blank_count})")
                    if RE_LONG_BLANK.search(q):
                        item_errs.append("mc: 'q' contains 5+ consecutive underscores (use exactly '____')")
                    if RE_ODD_BLANK.search(q):
                        item_errs.append("mc: 'q' contains 3 consecutive underscores (use exactly '____')")
                    if is_mini_dialogue(q):
                        stats.mini_dialogues += 1
                    norm_q = normalize_sentence(q)
                    if norm_q in seen_q:
                        item_errs.append(f"mc: duplicate normalized 'q' (same as {seen_q[norm_q]})")
                    else:
                        seen_q[norm_q] = str(item_id or idx + 1)
                    check_english_lint("q", q, errors=item_errs, warnings=item_warns)

            valid_opts = False
            if "opts" in item:
                if not isinstance(opts, list) or len(opts) != 4:
                    item_errs.append("mc: 'opts' must be a list of exactly 4 strings")
                else:
                    norm_opts: set[str] = set()
                    all_str = True
                    for oi, opt in enumerate(opts):
                        lbl = f"opts[{ANSWER_LETTERS[oi]}]"
                        if not isinstance(opt, str) or not opt.strip():
                            item_errs.append(f"mc: {lbl} must be a non-empty string")
                            all_str = False
                            continue
                        stripped_opt = opt.strip()
                        if stripped_opt != opt:
                            item_errs.append(f"mc: {lbl} has leading/trailing whitespace: {opt!r}")
                        no = normalize_sentence(stripped_opt)
                        if no in norm_opts:
                            item_errs.append(f"mc: duplicate option (case-insensitive): {opt!r}")
                        norm_opts.add(no)
                        if RE_META_OPTION.match(stripped_opt) or RE_META_OPTION_CI.match(stripped_opt):
                            item_errs.append(f"mc: forbidden meta-option in {lbl}: {opt!r}")
                        if RE_LEAKED_POS.search(stripped_opt):
                            item_errs.append(f"mc: leaked POS tag inside {lbl}: {opt!r} (use optHints instead)")
                        check_english_lint(lbl, stripped_opt, errors=item_errs, warnings=item_warns)
                    valid_opts = all_str and len(opts) == 4

            if "a" in item:
                if not isinstance(ans, str) or ans not in ANSWER_LETTER_SET:
                    item_errs.append(f"mc: 'a'={ans!r} must be A|B|C|D")
                else:
                    stats.answers[ans] += 1

            # optHints (required conditionally when topic/tag == 'word_type')
            if "optHints" in item:
                hints = item["optHints"]
                if not isinstance(hints, list) or len(hints) != 4 or any(
                    not isinstance(h, str) or not h.strip() for h in hints
                ):
                    item_errs.append("mc: 'optHints' must be a list of 4 non-empty strings")
            elif topic == "word_type" or item.get("tag") == "word_type":
                item_errs.append("mc: 'optHints' (4 strings) is REQUIRED for word_type")

            if isinstance(q, str) and q.count("____") == 1 and valid_opts and ans in ANSWER_LETTER_SET:
                chosen = opts[ANSWER_LETTERS.index(ans)]
                completed_sentence = q.replace("____", chosen, 1)
                check_english_lint(
                    "completed",
                    completed_sentence,
                    check_articles=True,
                    check_double_words=True,
                    errors=item_errs,
                    warnings=item_warns,
                )

        elif mode == "order":
            tokens = item.get("tokens")
            ans = item.get("a")

            valid_tokens = False
            tok_multi: list[str] | None = None
            if "tokens" in item:
                if not isinstance(tokens, list) or not (4 <= len(tokens) <= 13):
                    got = len(tokens) if isinstance(tokens, list) else type(tokens).__name__
                    item_errs.append(f"order: 'tokens' must be a list of 4..13 single-word strings (got {got})")
                else:
                    ok = True
                    for ti, tok in enumerate(tokens):
                        if not isinstance(tok, str) or not tok:
                            item_errs.append(f"order: tokens[{ti}] must be a non-empty string")
                            ok = False
                            continue
                        if re.search(r"\s", tok):
                            item_errs.append(f"order: tokens[{ti}]={tok!r} contains whitespace (single-word tokens only)")
                            ok = False
                        if tok in (".", ",", ";", ":"):
                            item_errs.append(f"order: tokens[{ti}]={tok!r} should not be a separate token")
                        elif tok.endswith(".") and tok.lower() not in ORDER_ABBREVIATIONS:
                            item_errs.append(f"order: tokens[{ti}]={tok!r} should not include trailing period")
                        elif tok.endswith(","):
                            item_errs.append(f"order: tokens[{ti}]={tok!r} should not include trailing comma")
                        check_english_lint(
                            f"tokens[{ti}]",
                            tok,
                            check_space_punct=False,
                            errors=item_errs,
                            warnings=item_warns,
                        )
                        # Detect weird camelCase like "tV" (excluding known brands like iPhone, eBay, macOS)
                        if (
                            len(tok) >= 2
                            and tok[0].islower()
                            and any(c.isupper() for c in tok[1:])
                            and tok not in KNOWN_MIXED_CASE
                        ):
                            item_warns.append(f"order: tokens[{ti}]={tok!r} has unusual mixed casing")
                    valid_tokens = ok
                    if valid_tokens:
                        tok_multi = tokenize_for_multiset(tokens)

            norm_a: str | None = None
            if "a" in item:
                if not isinstance(ans, str) or len(ans.strip()) < 5:
                    item_errs.append("order: 'a' must be a non-empty sentence (min 5 chars)")
                else:
                    if "\n" in ans or is_mini_dialogue(ans) or RE_DIALOGUE_A.search(ans):
                        item_errs.append("order: mini-dialogues / multiline sentences are NOT allowed in order mode")
                        stats.mini_dialogues += 1
                    ans_s = ans.strip()
                    if ans_s != ans:
                        item_errs.append("order: 'a' has leading/trailing whitespace")
                    ans_tail = ans_s.rstrip("\"'”’)")
                    if not ans_tail.endswith((".", "?", "!")):
                        item_errs.append(f"order: 'a' must end with '.', '?', or '!': {ans!r}")
                    norm_a = normalize_sentence(ans_s)
                    if norm_a in seen_order_a:
                        item_errs.append(f"order: duplicate normalized 'a' (same as {seen_order_a[norm_a]})")
                    else:
                        seen_order_a[norm_a] = str(item_id or idx + 1)
                    check_english_lint(
                        "a",
                        ans_s,
                        check_articles=True,
                        check_double_words=True,
                        errors=item_errs,
                        warnings=item_warns,
                    )
                    completed_sentence = ans_s

                    if valid_tokens and tok_multi is not None:
                        # End punctuation check
                        if ans_tail.endswith("?"):
                            if tokens[-1] != "?":
                                item_errs.append("order: sentence ends with '?' so tokens[-1] must be separate '?'")
                        elif ans_tail.endswith("!"):
                            if tokens[-1] != "!":
                                item_errs.append("order: sentence ends with '!' so tokens[-1] must be separate '!'")
                        else:
                            if tokens[-1] in ("?", "!"):
                                item_errs.append(f"order: tokens[-1]={tokens[-1]!r} but 'a' ends with {ans_tail[-1]!r}")

                        # Multiset match against `a`
                        ans_multi = tokenize_for_multiset(ans_s.split())
                        if tok_multi != ans_multi:
                            diff_tok = list((Counter(tok_multi) - Counter(ans_multi)).elements())
                            diff_ans = list((Counter(ans_multi) - Counter(tok_multi)).elements())
                            item_errs.append(
                                f"order: token multiset != 'a' (extra in tokens={diff_tok}, missing={diff_ans})"
                            )

                        # Unshuffled warning
                        joined = " ".join(tokens)
                        joined_norm = re.sub(r"[.,;:]", "", normalize_sentence(joined))
                        ans_norm_nopunct = re.sub(r"[.,;:]", "", normalize_sentence(ans_s))
                        if joined_norm == ans_norm_nopunct:
                            item_warns.append("order: 'tokens' are already in canonical answer order (shuffle them)")

                        # Capitalization warning for ordinary first word
                        for ti, tok in enumerate(tokens):
                            if tok[0].isupper() and not is_allowed_capitalized_order_token(tok, ans_s):
                                item_warns.append(
                                    f"order: tokens[{ti}]={tok!r} is capitalized (lowercase ordinary first words; keep proper nouns & I/I'm/I'd/I've/I'll)"
                                )

            # altAnswers (always validated independently of tokens/a validity)
            if "altAnswers" in item:
                alts = item["altAnswers"]
                if not isinstance(alts, list):
                    item_errs.append("order: 'altAnswers' must be a list of strings")
                else:
                    seen_alts = {norm_a} if norm_a is not None else set()
                    for ai, alt in enumerate(alts):
                        if not isinstance(alt, str) or len(alt.strip()) < 5:
                            item_errs.append(f"order: altAnswers[{ai}] must be a non-empty string (min 5 chars)")
                            continue
                        alt_s = alt.strip()
                        if "\n" in alt_s:
                            item_errs.append(f"order: altAnswers[{ai}] must be single-line")
                        alt_tail = alt_s.rstrip("\"'”’)")
                        if not alt_tail.endswith((".", "?", "!")):
                            item_errs.append(f"order: altAnswers[{ai}] must end with '.', '?', or '!'")
                        na = normalize_sentence(alt_s)
                        if na in seen_alts:
                            item_errs.append(f"order: altAnswers[{ai}] duplicates 'a' or another altAnswer")
                        seen_alts.add(na)
                        if tok_multi is not None:
                            alt_multi = tokenize_for_multiset(alt_s.split())
                            if alt_multi != tok_multi:
                                diff_t = list((Counter(tok_multi) - Counter(alt_multi)).elements())
                                diff_a = list((Counter(alt_multi) - Counter(tok_multi)).elements())
                                item_errs.append(
                                    f"order: altAnswers[{ai}] token multiset mismatch (extra={diff_t}, missing={diff_a})"
                                )
                        check_english_lint(
                            f"altAnswers[{ai}]",
                            alt_s,
                            check_articles=True,
                            check_double_words=True,
                            errors=item_errs,
                            warnings=item_warns,
                        )

        elif mode == "fill":
            q = item.get("q")
            hint = item.get("hint")
            ans = item.get("a")

            if "q" in item:
                if not isinstance(q, str) or len(q.strip()) < 5:
                    item_errs.append("fill: 'q' must be a non-empty string (min 5 chars)")
                else:
                    blank_count = q.count("____")
                    if blank_count != 1:
                        item_errs.append(f"fill: 'q' must contain '____' exactly once (found {blank_count})")
                    if RE_LONG_BLANK.search(q):
                        item_errs.append("fill: 'q' contains 5+ consecutive underscores (use exactly '____')")
                    if RE_ODD_BLANK.search(q):
                        item_errs.append("fill: 'q' contains 3 consecutive underscores (use exactly '____')")
                    if is_mini_dialogue(q):
                        stats.mini_dialogues += 1
                    norm_q = normalize_sentence(q)
                    if norm_q in seen_q:
                        item_errs.append(f"fill: duplicate normalized 'q' (same as {seen_q[norm_q]})")
                    else:
                        seen_q[norm_q] = str(item_id or idx + 1)
                    check_english_lint("q", q, errors=item_errs, warnings=item_warns)

            if "hint" in item:
                if not isinstance(hint, str) or not hint.strip():
                    item_errs.append("fill: 'hint' must be a non-empty string")
                else:
                    check_english_lint("hint", hint, errors=item_errs, warnings=item_warns)

            if "posHint" in item:
                ph = item["posHint"]
                if not isinstance(ph, str) or not ph.strip():
                    item_errs.append("fill: 'posHint' must be a non-empty string when present")

            if "a" in item:
                if not isinstance(ans, str) or not ans.strip():
                    item_errs.append("fill: 'a' must be a non-empty string")
                else:
                    if ans.strip() != ans:
                        item_errs.append("fill: 'a' has leading/trailing whitespace")
                    check_english_lint("a", ans, errors=item_errs, warnings=item_warns)

            if isinstance(q, str) and q.count("____") == 1 and isinstance(ans, str) and ans.strip():
                completed_sentence = q.replace("____", ans.strip(), 1)
                check_english_lint(
                    "completed",
                    completed_sentence,
                    check_articles=True,
                    check_double_words=True,
                    errors=item_errs,
                    warnings=item_warns,
                )

            if "altAnswers" in item:
                alts = item["altAnswers"]
                if not isinstance(alts, list):
                    item_errs.append("fill: 'altAnswers' must be a list of non-empty strings")
                else:
                    seen_alts = {normalize_sentence(ans)} if isinstance(ans, str) else set()
                    for ai, alt in enumerate(alts):
                        if not isinstance(alt, str) or not alt.strip():
                            item_errs.append(f"fill: altAnswers[{ai}] must be a non-empty string")
                            continue
                        if alt.strip() != alt:
                            item_errs.append(f"fill: altAnswers[{ai}] has leading/trailing whitespace")
                        na = normalize_sentence(alt)
                        if na in seen_alts:
                            item_errs.append(f"fill: altAnswers[{ai}]={alt!r} duplicates 'a' or another altAnswer")
                        seen_alts.add(na)
                        check_english_lint(f"altAnswers[{ai}]", alt, errors=item_errs, warnings=item_warns)
                        if isinstance(q, str) and q.count("____") == 1:
                            alt_comp = q.replace("____", alt.strip(), 1)
                            check_english_lint(
                                f"altCompleted[{ai}]",
                                alt_comp,
                                check_articles=True,
                                check_double_words=True,
                                errors=item_errs,
                                warnings=item_warns,
                            )

        elif mode == "error":
            q = item.get("q")
            opts = item.get("opts")
            ans = item.get("a")
            correction = item.get("correction")
            corr_sent = item.get("correctedSentence")

            marker_texts: list[str] | None = None
            if "q" in item:
                if not isinstance(q, str) or len(q.strip()) < 10:
                    item_errs.append("error: 'q' must be a non-empty string (min 10 chars)")
                else:
                    if "\n" in q or is_mini_dialogue(q) or RE_DIALOGUE_A.search(q):
                        item_errs.append("error: mini-dialogues / multiline sentences are NOT allowed in error mode")
                        stats.mini_dialogues += 1
                    norm_q = normalize_sentence(q)
                    if norm_q in seen_q:
                        item_errs.append(f"error: duplicate normalized 'q' (same as {seen_q[norm_q]})")
                    else:
                        seen_q[norm_q] = str(item_id or idx + 1)

                    matches = RE_ERROR_MARKER.findall(q)
                    letters = [m[0] for m in matches]
                    if letters != ["A", "B", "C", "D"]:
                        item_errs.append(
                            f"error: 'q' must contain [A:...] [B:...] [C:...] [D:...] once each in order (found {letters})"
                        )
                    else:
                        unwrapped = RE_ERROR_MARKER.sub(lambda m: m.group(2), q)
                        if "[" in unwrapped or "]" in unwrapped:
                            item_errs.append("error: 'q' contains stray or malformed '[' / ']' brackets")
                        marker_texts = [m[1] for m in matches]
                        for mi, mt in enumerate(marker_texts):
                            if not mt.strip():
                                item_errs.append(f"error: marker [{ANSWER_LETTERS[mi]}:...] cannot be empty")
                            elif mt != mt.strip():
                                item_errs.append(
                                    f"error: marker [{ANSWER_LETTERS[mi]}:{mt!r}] has leading/trailing whitespace"
                                )
                    # Note: do NOT run a/an or double-word checks on raw error.q because it holds an intentional error
                    check_english_lint("q", q, errors=item_errs, warnings=item_warns)

            if "opts" in item:
                if not isinstance(opts, list) or len(opts) != 4:
                    item_errs.append("error: 'opts' must be a list of exactly 4 strings")
                else:
                    for oi, opt in enumerate(opts):
                        if not isinstance(opt, str) or not opt.strip():
                            item_errs.append(f"error: opts[{ANSWER_LETTERS[oi]}] must be a non-empty string")
                        elif marker_texts is not None and opt != marker_texts[oi]:
                            item_errs.append(
                                f"error: opts[{ANSWER_LETTERS[oi]}]={opt!r} != bracketed text {marker_texts[oi]!r}"
                            )

            if "a" in item:
                if not isinstance(ans, str) or ans not in ANSWER_LETTER_SET:
                    item_errs.append(f"error: 'a'={ans!r} must be A|B|C|D")
                else:
                    stats.answers[ans] += 1

            if "correction" in item:
                if not isinstance(correction, str) or not correction.strip():
                    item_errs.append("error: 'correction' must be a non-empty string")
                else:
                    if correction.strip() != correction:
                        item_errs.append("error: 'correction' has leading/trailing whitespace")
                    check_english_lint("correction", correction, errors=item_errs, warnings=item_warns)
                    if (
                        isinstance(opts, list)
                        and len(opts) == 4
                        and ans in ANSWER_LETTER_SET
                        and isinstance(opts[ANSWER_LETTERS.index(ans)], str)
                    ):
                        wrong_text = opts[ANSWER_LETTERS.index(ans)]
                        if correction.strip().lower() == wrong_text.strip().lower():
                            item_errs.append(
                                f"error: 'correction'={correction!r} must differ from opts[{ans}]={wrong_text!r}"
                            )

            if "correctedSentence" in item:
                if not isinstance(corr_sent, str) or len(corr_sent.strip()) < 5:
                    item_errs.append("error: 'correctedSentence' must be a non-empty sentence (min 5 chars)")
                else:
                    if "\n" in corr_sent:
                        item_errs.append("error: 'correctedSentence' must be single-line")
                    if corr_sent.strip() != corr_sent:
                        item_errs.append("error: 'correctedSentence' has leading/trailing whitespace")
                    norm_cs = normalize_sentence(corr_sent)
                    if norm_cs in seen_error_corr:
                        item_errs.append(
                            f"error: duplicate normalized 'correctedSentence' (same as {seen_error_corr[norm_cs]})"
                        )
                    else:
                        seen_error_corr[norm_cs] = str(item_id or idx + 1)
                    check_english_lint(
                        "correctedSentence",
                        corr_sent,
                        check_articles=True,
                        check_double_words=True,
                        errors=item_errs,
                        warnings=item_warns,
                    )
                    completed_sentence = corr_sent

                    if (
                        isinstance(q, str)
                        and marker_texts is not None
                        and ans in ANSWER_LETTER_SET
                        and isinstance(correction, str)
                        and correction.strip()
                    ):
                        expected_cs = build_error_substitution(q, ans, correction)
                        actual_cs = normalize_punct_spaces(corr_sent)
                        if expected_cs != actual_cs:
                            item_errs.append(
                                f"error: substitution mismatch -> expected {expected_cs!r}, got {actual_cs!r}"
                            )

        if completed_sentence is not None:
            norm_comp = normalize_sentence(completed_sentence)
            stats.completed_sentences.append((str(item_id or idx + 1), norm_comp))
            if mode in ("mc", "fill"):
                if norm_comp in seen_completed_local:
                    item_warns.append(
                        f"{mode}: duplicate completed sentence within file (same as {seen_completed_local[norm_comp]})"
                    )
                else:
                    seen_completed_local[norm_comp] = str(item_id or idx + 1)

        for e in item_errs:
            stats.errors.append(f"{ref} {e}")
        for w in item_warns:
            stats.warnings.append(f"{ref} {w}")
        stats.items.append(item)

    # -----------------------------------------------------------------------
    # File-level Count & Optional Ratio Gates
    # -----------------------------------------------------------------------
    n = stats.count
    enforce_file_gates = (not is_draft) or strict_drafts

    if n < min_count:
        draft_note = " (draft topic)" if is_draft and not strict_drafts else ""
        msg = f"[{rel}] item count {n} < min_count {min_count}{draft_note}"
        if strict and enforce_file_gates:
            stats.errors.append(msg)
        else:
            stats.warnings.append(msg)

    if not check_ratios:
        return stats

    # Curated legacy preservation (>= 10 in mc & order when N >= 50, original 14 legacy topics only)
    if topic in LEGACY_TOPICS and mode in ("mc", "order") and n >= 50:
        curated_n = stats.sources["curated"]
        if curated_n < 10:
            stats.errors.append(f"[{rel}] curated count {curated_n} < 10 (preserve 10 legacy items as source:'curated')")

    enforce_ratios = (strict or n >= min_count) and enforce_file_gates
    ratio_sink = stats.errors if enforce_ratios else stats.warnings

    # Difficulty distribution: easy [0.38, 0.52], medium [0.34, 0.46], hard [0.10, 0.22]
    diff_bounds = {
        "easy": (0.38, 0.52),
        "medium": (0.34, 0.46),
        "hard": (0.10, 0.22),
    }
    for dname, (lo, hi) in diff_bounds.items():
        cnt = stats.difficulties[dname]
        ratio = cnt / n
        if ratio < lo - EPS or ratio > hi + EPS:
            ratio_sink.append(
                f"[{rel}] difficulty '{dname}' = {cnt}/{n} ({ratio:.1%}) outside [{lo:.0%}, {hi:.0%}]"
            )

    # Mini-dialogues: mc & fill [0.22, 0.40]; order & error == 0 (per-item already erred for order/error)
    if mode in ("mc", "fill"):
        md_ratio = stats.mini_dialogues / n
        if md_ratio < 0.22 - EPS or md_ratio > 0.40 + EPS:
            ratio_sink.append(
                f"[{rel}] mini-dialogues = {stats.mini_dialogues}/{n} ({md_ratio:.1%}) outside [22%, 40%]"
            )

    # Contexts: >= 7 distinct, max <= 0.24 * N
    distinct_ctx = len(stats.contexts)
    if distinct_ctx < 7:
        ratio_sink.append(f"[{rel}] distinct contexts = {distinct_ctx} < 7")
    max_ctx_allowed = 0.24 * n + EPS
    for cname, cnt in sorted(stats.contexts.items()):
        if cnt > max_ctx_allowed:
            ratio_sink.append(
                f"[{rel}] context '{cname}' = {cnt}/{n} ({cnt / n:.1%}) exceeds max 24% ({int(0.24 * n)})"
            )

    # Subskills: >= 5 distinct, max <= 0.30 * N
    distinct_sub = len(stats.subskills)
    if distinct_sub < 5:
        ratio_sink.append(f"[{rel}] distinct subskills = {distinct_sub} < 5")
    max_sub_allowed = 0.30 * n + EPS
    for sname, cnt in sorted(stats.subskills.items()):
        if cnt > max_sub_allowed:
            ratio_sink.append(
                f"[{rel}] subskill '{sname}' = {cnt}/{n} ({cnt / n:.1%}) exceeds max 30% ({int(0.30 * n)})"
            )

    # Answer balance A/B/C/D for mc & error: [round(0.20*N), round(0.30*N)]
    if mode in ("mc", "error"):
        lo_ans = round(0.20 * n)
        hi_ans = round(0.30 * n)
        for letter in ANSWER_LETTERS:
            cnt = stats.answers[letter]
            if cnt < lo_ans or cnt > hi_ans:
                ratio_sink.append(
                    f"[{rel}] answer '{letter}' balance = {cnt}/{n} outside [{lo_ans}, {hi_ans}] (20%-30%)"
                )

    # Speaking tip coverage: >= 0.30 * N
    if stats.tips + EPS < 0.30 * n:
        ratio_sink.append(
            f"[{rel}] Vietnamese 'tip' count = {stats.tips}/{n} ({stats.tips / n:.1%}) < 30%"
        )

    return stats


def check_cross_mode_overlaps(topic: str, mode_stats: dict[str, FileStats]) -> tuple[int, list[str], list[str]]:
    """
    Count exact normalized completed-sentence overlaps across the 4 modes of a topic.
    Returns (overlap_count, errors, details).
    """
    sent_to_modes: dict[str, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for mode, st in mode_stats.items():
        if not st.exists:
            continue
        for item_id, norm_s in st.completed_sentences:
            sent_to_modes[norm_s][mode].append(item_id)

    overlap_details: list[str] = []
    overlap_count = 0
    for norm_s, by_mode in sorted(sent_to_modes.items()):
        if len(by_mode) >= 2:
            overlap_count += len(by_mode) - 1
            refs = ", ".join(f"{m}:{ids[0]}" for m, ids in sorted(by_mode.items()))
            preview = norm_s if len(norm_s) <= 80 else norm_s[:77] + "..."
            overlap_details.append(f"({refs}) -> {preview!r}")

    errs: list[str] = []
    if overlap_count > 3:
        errs.append(
            f"[{topic}] cross-mode exact completed-sentence overlaps = {overlap_count} (> 3 max): "
            + "; ".join(overlap_details[:8])
            + (" ..." if len(overlap_details) > 8 else "")
        )
    return overlap_count, errs, overlap_details


# ---------------------------------------------------------------------------
# Output Formatters
# ---------------------------------------------------------------------------

def print_progress(data_dir: Path, min_count: int) -> None:
    topics_dir = data_dir / "topics"
    header = (
        f"{'Topic':<26} {'Pref':<5} "
        f"{'mc':>6} {'order':>6} {'fill':>6} {'error':>6} "
        f"{'Total':>8} {'Status':<10}"
    )
    sep = "-" * len(header)
    min_note = f" (min={min_count}/mode)" if min_count > 0 else ""
    print(f"\nBe Heard Grammar Question Bank Overview{min_note}")
    print(sep)
    print(header)
    print(sep)

    mode_totals = Counter[str]()
    grand_total = 0
    files_present = 0

    for topic in TOPICS:
        prefix = TOPIC_PREFIXES[topic]
        counts: dict[str, int | None] = {}
        topic_sum = 0
        for mode in MODES:
            p = topics_dir / topic / f"{mode}.json"
            if not p.is_file():
                counts[mode] = None
                continue
            files_present += 1
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
                c = len(d.get("items", [])) if isinstance(d, dict) and isinstance(d.get("items"), list) else 0
            except Exception:
                c = -1
            counts[mode] = c
            if c >= 0:
                topic_sum += c
                mode_totals[mode] += c

        grand_total += topic_sum

        def fmt_cell(c: int | None) -> str:
            if c is None:
                return f"{'-':>6}"
            if c < 0:
                return f"{'ERR':>6}"
            return f"{c:>6}"

        status_label = "draft" if topic in DRAFT_TOPICS else "published"
        print(
            f"{topic:<26} {prefix:<5} "
            f"{fmt_cell(counts['mc'])} {fmt_cell(counts['order'])} "
            f"{fmt_cell(counts['fill'])} {fmt_cell(counts['error'])} "
            f"{topic_sum:>8} {status_label:<10}"
        )

    print(sep)
    print(
        f"{'TOTAL':<26} {str(len(TOPICS)):<5} "
        f"{mode_totals['mc']:>6} {mode_totals['order']:>6} "
        f"{mode_totals['fill']:>6} {mode_totals['error']:>6} "
        f"{grand_total:>8}"
    )
    print(f"Files present: {files_present}/{len(TOPICS) * len(MODES)} | Total items: {grand_total}\n")


def print_report(all_stats: dict[str, dict[str, FileStats]], overlaps: dict[str, tuple[int, list[str]]]) -> None:
    print("\n=== Detailed QA Report ===")
    for topic, modes_map in all_stats.items():
        ov_cnt, ov_details = overlaps.get(topic, (0, []))
        draft_tag = " [DRAFT]" if topic in DRAFT_TOPICS else ""
        print(f"\nTopic: {topic} ({TOPIC_PREFIXES[topic]}){draft_tag} | cross-mode overlaps: {ov_cnt}/3")
        for d in ov_details:
            print(f"  overlap: {d}")
        for mode in MODES:
            st = modes_map[mode]
            if not st.exists:
                print(f"  - {mode:<5}: MISSING")
                continue
            d_str = f"E:{st.difficulties['easy']} M:{st.difficulties['medium']} H:{st.difficulties['hard']}"
            s_str = f"cur:{st.sources['curated']} auth:{st.sources['authored']} man:{st.sources['manual']}"
            ans_str = (
                f" | ans A:{st.answers['A']} B:{st.answers['B']} C:{st.answers['C']} D:{st.answers['D']}"
                if mode in ("mc", "error")
                else ""
            )
            max_ctx = max(st.contexts.values()) if st.contexts else 0
            max_sub = max(st.subskills.values()) if st.subskills else 0
            status = "PASS" if not st.errors else f"FAIL({len(st.errors)}E)"
            print(
                f"  - {mode:<5}: {st.count:>3} items | {status:<10} | {len(st.warnings)}W | "
                f"{s_str} | {d_str} | dlg:{st.mini_dialogues} | tip:{st.tips} | "
                f"ctx:{len(st.contexts)}(max {max_ctx}) | sub:{len(st.subskills)}(max {max_sub}){ans_str}"
            )


def print_sample(all_stats: dict[str, dict[str, FileStats]], sample_n: int, seed: str | None) -> None:
    pool: list[tuple[str, str, dict[str, Any]]] = []
    for topic, modes_map in all_stats.items():
        for mode in MODES:
            for it in modes_map[mode].items:
                pool.append((topic, mode, it))
    if not pool:
        print("\n[sample] No items available to sample.")
        return
    rng = random.Random(seed)
    k = min(sample_n, len(pool))
    chosen = rng.sample(pool, k)
    print(f"\n=== Random QA Sample ({k}/{len(pool)} items, seed={seed!r}) ===")
    for i, (topic, mode, it) in enumerate(chosen, 1):
        print(
            f"\n[{i}] {it.get('id')} ({topic}/{mode} | {it.get('difficulty')} | "
            f"{it.get('context')} | {it.get('subskill')} | {it.get('source')})"
        )
        if mode == "mc":
            print(f"  Q: {it.get('q')}")
            for li, opt in enumerate(it.get("opts", [])):
                mark = "*" if ANSWER_LETTERS[li] == it.get("a") else " "
                print(f"   {mark}{ANSWER_LETTERS[li]}. {opt}")
            if "optHints" in it:
                print(f"  optHints: {it['optHints']}")
        elif mode == "order":
            print(f"  Tokens ({len(it.get('tokens', []))}): {it.get('tokens')}")
            print(f"  A: {it.get('a')}")
            if it.get("altAnswers"):
                print(f"  Alt: {it['altAnswers']}")
        elif mode == "fill":
            print(f"  Q: {it.get('q')}  [hint: {it.get('hint')}]")
            if it.get("posHint"):
                print(f"  posHint: {it['posHint']}")
            print(f"  A: {it.get('a')}  alt: {it.get('altAnswers', [])}")
        elif mode == "error":
            print(f"  Q: {it.get('q')}")
            print(f"  A: {it.get('a')} -> {it.get('correction')!r}")
            print(f"  Corrected: {it.get('correctedSentence')}")
        print(f"  Exp: {it.get('exp')}")
        print(f"  Trans: {it.get('trans')}")
        if it.get("tip"):
            print(f"  Tip: {it['tip']}")


# ---------------------------------------------------------------------------
# CLI Entrypoint
# ---------------------------------------------------------------------------

def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    default_data_dir = Path(__file__).resolve().parent.parent / "data"
    parser = argparse.ArgumentParser(
        description="Validate Be Heard Grammar Question Bank v2 JSON files (read-only technical QA)."
    )
    parser.add_argument(
        "--topic",
        action="append",
        dest="topics",
        metavar="ID",
        help="Topic ID to validate (repeatable). Valid: " + ", ".join(TOPICS),
    )
    parser.add_argument("--all", action="store_true", help=f"Validate all {len(TOPICS)} topics.")
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Enforce missing-file and min-count checks as errors.",
    )
    parser.add_argument(
        "--strict-drafts",
        action="store_true",
        help="Also enforce file-level min-count and ratio checks on draft topics.",
    )
    parser.add_argument(
        "--check-ratios",
        action="store_true",
        help="Also check optional diversity/balance distribution ratios (difficulty, contexts, subskills, A/B/C/D, tips).",
    )
    parser.add_argument("--report", action="store_true", help="Print per-topic/mode statistics breakdown.")
    parser.add_argument(
        "--progress",
        action="store_true",
        help=f"Print overview table of all {len(TOPICS)} topics x {len(MODES)} modes.",
    )
    parser.add_argument(
        "--min-count",
        type=int,
        default=0,
        help="Minimum items per mode file (default: 0; empty modes allowed).",
    )
    parser.add_argument("--sample", type=int, default=0, metavar="N", help="Print N random items for human QA.")
    parser.add_argument("--seed", type=str, default=None, help="Random seed for --sample.")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=default_data_dir,
        help="Path to data directory (default: auto-detected).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    data_dir: Path = args.data_dir.resolve()

    if args.min_count < 0:
        print("Error: --min-count must be a non-negative integer (>= 0).", file=sys.stderr)
        return 1

    if args.progress:
        print_progress(data_dir, args.min_count)
        if not args.all and not args.topics and args.sample <= 0 and not args.report:
            return 0

    selected_topics: list[str] = []
    if args.all:
        selected_topics = list(TOPICS)
    elif args.topics:
        for t in args.topics:
            if t not in TOPIC_PREFIXES:
                print(
                    f"Error: unknown topic {t!r}. Valid topics: {', '.join(TOPICS)}",
                    file=sys.stderr,
                )
                return 1
            if t not in selected_topics:
                selected_topics.append(t)
    else:
        print("No action selected. Use --progress, --topic <id>, or --all (see --help).", file=sys.stderr)
        return 1

    global_ids: dict[str, str] = {}
    all_stats: dict[str, dict[str, FileStats]] = {}
    overlaps: dict[str, tuple[int, list[str]]] = {}
    all_errors: list[str] = []
    all_warnings: list[str] = []
    files_checked = 0
    total_items = 0

    for topic in selected_topics:
        mode_map: dict[str, FileStats] = {}
        is_draft = topic in DRAFT_TOPICS
        for mode in MODES:
            path = data_dir / "topics" / topic / f"{mode}.json"
            st = validate_file(
                topic,
                mode,
                path,
                min_count=args.min_count,
                strict=args.strict,
                global_ids=global_ids,
                is_draft=is_draft,
                strict_drafts=args.strict_drafts,
                check_ratios=args.check_ratios,
            )
            mode_map[mode] = st
            if st.exists:
                files_checked += 1
                total_items += st.count
            all_errors.extend(st.errors)
            all_warnings.extend(st.warnings)

        topic_total = sum(st.count for st in mode_map.values() if st.exists)
        if not is_draft and topic_total == 0:
            msg = (
                f"[{topic}] published topic has 0 items across all 4 modes "
                "(add items to at least 1 mode or set status to 'draft')"
            )
            if args.strict:
                all_errors.append(msg)
            else:
                all_warnings.append(msg)

        ov_cnt, ov_errs, ov_details = check_cross_mode_overlaps(topic, mode_map)
        overlaps[topic] = (ov_cnt, ov_details)
        all_errors.extend(ov_errs)
        all_stats[topic] = mode_map

    if args.report:
        print_report(all_stats, overlaps)

    if args.sample > 0:
        print_sample(all_stats, args.sample, args.seed)

    if all_warnings:
        print(f"\nWARNINGS ({len(all_warnings)}):")
        for w in all_warnings:
            print(f"  WARN  {w}")

    if all_errors:
        print(f"\nERRORS ({len(all_errors)}):")
        for e in all_errors:
            print(f"  ERROR {e}")

    verdict = "PASS" if not all_errors else "FAIL"
    print(
        f"\n[{verdict}] Checked {len(selected_topics)} topic(s), {files_checked} existing file(s), "
        f"{total_items} item(s) | {len(all_errors)} error(s), {len(all_warnings)} warning(s)."
    )
    return 0 if not all_errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
