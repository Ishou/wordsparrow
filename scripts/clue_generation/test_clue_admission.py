import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from clue_admission import refusal_reason  # noqa: E402

ADJ = frozenset({"militaire", "souterrain"})


def _reason(source, clue, pos="verbe", status="inflected"):
    return refusal_reason(source, clue, pos, status, ADJ)


@pytest.mark.parametrize("source, clue, pos", [
    ("Proposer", "Proposais", "verbe"),
    ("Convoitise", "Convoitises", "nom"),
    ("Déclarer solennellement", "Déclare solennellement", "verbe"),
    ("Marquer l'esprit", "Marqueriez l'esprit", "verbe"),
    ("Rendre plus courageux", "Rendra plus courageux", "verbe"),
    ("Réprouvé par tous", "Réprouvé par tous", "verbe"),
    ("Tige d'une fleur", "Tiges d'une fleur", "nom"),
    ("Mériter", "Que tu mérites", "verbe"),
    ("Blâmer, réprouver", "Blâmera, réprouvera", "verbe"),
])
def test_measured_safe_shapes_are_admitted(source, clue, pos):
    assert _reason(source, clue, pos) is None


@pytest.mark.parametrize("source, clue, pos, reason", [
    ("Se sauver au loin", "Se sauvez au loin", "verbe", "person-bound"),
    ("Payer sa part", "Payaient sa part", "verbe", "person-bound"),
    ("Avoir sur soi", "Qu’ils aient sur soi", "verbe", "person-bound"),
    ("S'évader", "S’évadons", "verbe", "person-bound"),
    ("Être aussi fort que", "Seraient aussi fort que", "verbe", "copula"),
    ("Dépecer une bête morte", "Dépècera une bête mort", "verbe", "multi-change"),
    ("Grand faucon de chasse", "Grands faucons de chasse", "nom", "multi-change"),
    ("Du camp opposé", "Du camp opposées", "adj", "late-head"),
    ("Mûr à point", "Mûr à points", "verbe", "late-head"),
    ("Propos déraisonnable", "Propos déraisonnable", "nom", "unchanged-nominal"),
    ("Qui traîne", "Qui traînent", "adj", "relative"),
    ("Chemin de fer souterrain", "Chemins de fer souterrain", "nom", "nominal-tail"),
    ("Personne voyante", "Personnes voyante", "nom", "nominal-tail"),
    ("Ne pas être semblable", "N'seraient pas semblable", "verbe", "multi-change"),
    ("Abandonner", "N’abandonneront pas", "verbe", "reshaped"),
    ("Hébéter par excès", "Que je hébète par excès", "verbe", "elision"),
])
def test_unproven_shapes_are_refused(source, clue, pos, reason):
    assert _reason(source, clue, pos) == reason


def test_any_status_other_than_inflected_is_refused():
    assert _reason("Glacial", "Glacial", "adj", "head-pos-mismatch") == "status"


def test_empty_clue_is_refused():
    assert _reason("Proposer", "") == "reshaped"
