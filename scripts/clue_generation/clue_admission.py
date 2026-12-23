"""Fail-closed admission gate for inflated clues (ADR-0122).

A shape ships only once a labelled sample showed it inflects cleanly; anything
else is refused with a reason, never repaired here.
"""
from __future__ import annotations

import re

_TOKEN = re.compile(r"[\wÀ-ÿŒœ]+(?:-[\wÀ-ÿŒœ]+)*")
_PAIR = re.compile(r"[\w-]+(?:,| et| ou) [\w-]+")

_MISSED_ELISION = re.compile(r"\bje h", re.IGNORECASE)

_PERSON_BOUND = frozenset({
    "se", "s", "son", "sa", "ses", "leur", "leurs", "soi", "sien", "sienne", "lui", "eux",
})
_PREPOSITIONS = frozenset({
    "de", "d", "du", "des", "à", "au", "aux", "en", "dans", "sur", "sous", "par", "pour",
    "avec", "sans", "chez", "vers", "contre", "entre", "comme", "hors",
})


def _tokens(text: str) -> list[str]:
    return [t.lower() for t in _TOKEN.findall(text)]


def refusal_reason(
    source_clue: str, clue: str, pos: str, status: str, adjectives: frozenset[str],
) -> str | None:
    """None when the clue belongs to the sure bucket, else why it is refused."""
    if status != "inflected":
        return "status"
    source, tokens = _tokens(source_clue), _tokens(clue)
    if not source or not tokens:
        return "reshaped"
    is_verb = pos == "verbe"
    if _PERSON_BOUND.intersection(tokens):
        return "person-bound"
    if source[0] == "être":
        return "copula"
    # Also refuses aspirated h ("je hais"): telling them apart needs a lexicon, and refusing is free.
    if _MISSED_ELISION.search(clue):
        return "elision"
    if is_verb and tokens[0] in ("que", "qu"):
        return None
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
