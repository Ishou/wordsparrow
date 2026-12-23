"""Fail-closed admission gate for inflated clues (ADR-0122).

A shape ships only once a labelled sample showed it inflects cleanly; anything
else is refused with a reason, never repaired here.
"""
from __future__ import annotations

import re
import unicodedata

_TOKEN = re.compile(r"[\wÀ-ÿŒœ]+(?:-[\wÀ-ÿŒœ]+)*")
_PAIR = re.compile(r"[\w-]+(?:,| et| ou) [\w-]+")

_MISSED_ELISION = re.compile(r"\bje [haeiouyàâéèêëîïôûùœ]", re.IGNORECASE)
_IMPERFECT_SUBJUNCTIVE = re.compile(r"(?:[âîû]n?t|(?:a|i|u|in)ss(?:es?|ent|ions|iez))$")
_THIRD_GROUP_IR = re.compile(
    r"(?:part|sort|sent|ment|dorm|serv|vêt|fu|cour|cueill|saill|bouill|ouvr|offr)ir$"
)

_PERSON_BOUND = frozenset({
    "se", "s", "son", "sa", "ses", "leur", "leurs", "soi", "sien", "sienne", "lui", "eux",
})
_PREPOSITIONS = frozenset({
    "de", "d", "du", "des", "à", "au", "aux", "en", "dans", "sur", "sous", "par", "pour",
    "avec", "sans", "chez", "vers", "contre", "entre", "comme", "hors",
})

# Shared prefixes and forms of `aller`, which match by accident (`ralentiras` / "Iras").
_NOT_A_ROOT = (
    "contr", "inter", "trans", "super", "entre", "avant", "apres", "moins", "toute",
    "irais", "irait", "iraie", "irons", "iront", "iriez", "irion",
)
_PREFIXED_UNIT = re.compile(
    r"(?:yocto|zepto|atto|femto|pico|nano|micro|milli|centi|déci|déca|hecto|kilo|méga|giga|téra|p[eé]ta"
    r"|exa|zetta|yotta)(?:lux|lumen|volt|voltampère|ampère|watt|curie|pascal|litre|calorie|gramme)s?$"
)
_EVERYDAY_UNIT = re.compile(
    r"(?:kilo(?:watt|volt|calorie|gramme|ampère|pascal)|milli(?:gramme|litre|volt|ampère|watt)"
    r"|(?:centi|déci|déca)(?:litre|gramme)|hecto(?:litre|gramme|pascal)|micro(?:gramme|volt|ampère)"
    r"|méga(?:watt|volt|pascal)|gigawatt|nanogramme|térawatt)s?$"
)
_PRESENT_IN_SS = re.compile(r"(?:aiss|oiss|puiss|fass)(?:e|es|ent|ions|iez)$")
_PRESENT_IN_SS_LEMMA = re.compile(r"(?:ître|pouvoir|faire)$")


def _tokens(text: str) -> list[str]:
    return [t.lower() for t in _TOKEN.findall(text)]


def _plain(text: str) -> str:
    folded = unicodedata.normalize("NFD", text.lower().replace("œ", "oe"))
    return "".join(c for c in folded if not unicodedata.combining(c))


def _leaks_root(surface: str, tokens: list[str]) -> bool:
    """`attendrira` shows through "Rendra plus tendre", `endigue` through "Pose une digue"."""
    word = _plain(surface)
    return any(
        len(t) >= 5 and t[:5] in word and not t.startswith(_NOT_A_ROOT)
        for t in map(_plain, tokens)
    )


def _only_imperfect_subjunctive(surface: str, lemma: str) -> bool:
    """`finisse` is also a present; `menât`, `portasse` and `partisse` are not."""
    if not _IMPERFECT_SUBJUNCTIVE.search(surface):
        return False
    if lemma.endswith("sser"):
        return surface.endswith("ât") or "ssass" in surface
    if _PRESENT_IN_SS_LEMMA.search(lemma) and _PRESENT_IN_SS.search(surface):
        return False
    second_group = lemma.endswith("ir") and not _THIRD_GROUP_IR.search(lemma)
    return not (second_group and surface.startswith(lemma[:-1] + "ss"))


def obscure_unit(surface: str) -> bool:
    """`yoctolumen` is derivable and in the lexicon, but nobody can be asked to find it."""
    return bool(_PREFIXED_UNIT.match(surface)) and not _EVERYDAY_UNIT.match(surface)


def refusal_reason(
    source_clue: str, clue: str, pos: str, status: str, adjectives: frozenset[str],
    surface: str = "", lemma: str = "",
) -> str | None:
    """None when the clue belongs to the sure bucket, else why it is refused."""
    if status not in ("inflected", "verbatim"):
        return "status"
    source, tokens = _tokens(source_clue), _tokens(clue)
    if not source or not tokens:
        return "reshaped"
    if obscure_unit(surface):
        return "obscure-unit"
    if _leaks_root(surface, tokens):
        return "leak"
    # Written for this very surface: no agreement to get wrong.
    if status == "verbatim":
        return None
    is_verb = pos == "verbe"
    if _PERSON_BOUND.intersection(tokens):
        return "person-bound"
    if source[0] == "être":
        return "copula"
    # Also refuses aspirated h ("je hais"): telling them apart needs a lexicon, and refusing is free.
    if _MISSED_ELISION.search(clue):
        return "elision"
    if is_verb and tokens[0] in ("que", "qu"):
        # The inflater only writes a present here, never the imperfect subjunctive.
        return "tense" if _only_imperfect_subjunctive(surface, lemma) else None
    if len(source) != len(tokens):
        return "reshaped"
    if "qui" in tokens:
        return "relative"
    if len(tokens) == 1:
        return None
    changed = [i for i, (a, b) in enumerate(zip(source, tokens)) if a != b]
    if not changed:
        return None if is_verb else "unchanged-nominal"
    if len(changed) > 1:
        return None if is_verb and _PAIR.fullmatch(clue) else "multi-change"
    if changed != [0]:
        return "late-head"
    if is_verb:
        return None
    tail = tokens[1:]
    if tail[0] in _PREPOSITIONS and not adjectives.intersection(tail):
        return None
    return "nominal-tail"
