import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from clue_admission import obscure_unit, refusal_reason  # noqa: E402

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
    ("Arriver à maturité", "Que je arrive à maturité", "verbe", "elision"),
])
def test_unproven_shapes_are_refused(source, clue, pos, reason):
    assert _reason(source, clue, pos) == reason


@pytest.mark.parametrize("source, clue, pos, status", [
    ("Glacial", "Glacial", "adj", "head-pos-mismatch"),
    ("Chassé de son pays", "Chassé de son pays", "nom", "identity"),
    ("Franc et honnête", "Franc et honnête", "adj", "no-inflection"),
])
def test_statuses_that_hide_a_missed_agreement_are_refused(source, clue, pos, status):
    assert _reason(source, clue, pos, status) == "status"


@pytest.mark.parametrize("surface, clue, reason", [
    ("célèbre", "De grande renommée", None),
    ("recluse", "Qui fuit ses semblables", None),
    ("attendrir", "Rendre plus tendre", "leak"),
    ("yoctolumen", "Flux infime", "obscure-unit"),
])
def test_clue_authored_for_the_surface_itself_skips_the_shape_rules(surface, clue, reason):
    assert refusal_reason(clue, clue, "nom", "verbatim", ADJ, surface, surface) == reason


def test_empty_clue_is_refused():
    assert _reason("Proposer", "") == "reshaped"


@pytest.mark.parametrize("surface, lemma, reason", [
    ("menât", "mener", "tense"),
    ("portasse", "porter", "tense"),
    ("partissent", "partir", "tense"),
    ("vînt", "venir", "tense"),
    ("passassent", "passer", "tense"),
    ("passes", "passer", None),
    ("finisse", "finir", None),
    ("paraisse", "paraître", None),
    ("fassent", "faire", None),
    ("parusse", "paraître", "tense"),
    ("mène", "mener", None),
])
def test_imperfect_subjunctive_is_refused_under_a_present_clue(surface, lemma, reason):
    clue = "Qu’il progresse"
    assert refusal_reason("Progresser", clue, "verbe", "inflected", ADJ, surface, lemma) == reason


@pytest.mark.parametrize("surface, clue, reason", [
    ("attendrira", "Rendra plus tendre", "leak"),
    ("agenouille", "Met à genoux", "leak"),
    ("ralentirons", "Irons moins vite", None),
    ("contrecarre", "Agit contre", None),
])
def test_clue_showing_the_answer_root_is_refused(surface, clue, reason):
    source = "Faire " + clue.split(" ", 1)[1]
    assert refusal_reason(source, clue, "verbe", "inflected", ADJ, surface, "") == reason


def test_only_everyday_prefixed_units_are_admitted():
    assert obscure_unit("yoctolumens") and obscure_unit("hectocurie")
    assert not any(map(obscure_unit, ["kilowatts", "centilitre", "exagérer", "picorer", "lumen"]))
