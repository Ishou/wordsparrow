# ADR-0122: Sure-bucket admission for inflated clues

## Status
Accepted

## Context
`inflect_clue.py` turns one lemma-form clue into a clue for every surface of the
paradigm. It ships whatever it produces unless a rule recognises a defect, so an
unforeseen shape becomes a visible grammar error, and each report has led to one
more agreement rule.

A blind reading of 638 inflated clues, 30 per shape, puts the error rate at about
5 % of inflated rows, concentrated in a few shapes. More than half of the clues
holding a person-bound pronoun are wrong (`enfuyez` ← "Se sauvez au loin"), while
verb-headed clues whose tail does not refer back to the subject showed no error.

## Decision
Admission is **fail-closed**. `clue_admission.refusal_reason` compares the source
clue with its inflected form and admits only allowlisted shapes. Everything else
is refused with a reason.

- **The inflater is frozen.** A defect is handled by refusing its shape, not by
  adding an agreement rule.
- **A shape is admitted on evidence only:** a fresh random sample, read by someone
  who does not see the shape.
- **A clue written for the surface itself (`verbatim`) skips the shape rules**, since
  nothing was inflected; root leaks and obscure units still refuse it. The other
  uninflected statuses stay refused: they hide missed agreements (`bannie` ← "Chassé
  de son pays", `loyales` ← "Franc et honnête").
- **A refused clue returns only through a reading of its exact surface form**,
  kept if already right and rewritten otherwise. It then lives in the curated
  tier, where nothing inflects it.
- **Opt-in until refilled.** `assemble_corpus.py --refused-out <path>` enables the
  gate and lists the refused rows, flagging words left without a clue. The gate
  becomes the default once those words are refilled.

## Evidence
Verdicts are a model's reading, pending a maintainer pass on the same samples.

| Sample | Clues | Wrong |
|---|---|---|
| Stratified, 30 per shape: errors caught by the gate | 85 | 0 missed |
| Admitted shapes, first holdout | 400 | 2, both refused |
| Second holdout | 300 | 3 (2 agreement, 1 factual) |
| Independent reader, counting root leaks | 1,500 | 41: 17 leaks, 15 sense, 9 grammar |

The last reader applied a stricter standard, and no sample was large enough to show
rare shapes: `Que je arrive` and present clues on imperfect subjunctives surfaced
from a direct search. The gate refuses both, root leaks (`attendrira` ← "Rendra
plus tendre") and prefixed units nobody writes (`yoctolumen`).

## Consequences
- An unforeseen shape costs vocabulary, not a wrong clue on a grid.
- About 23 % of inflated clues are refused, most of them correct, so enabling the
  gate depends on the refill.
- Sense errors, dull clues and noun-gender mismatches (`pêcheuses` ← "Hommes à la
  ligne") remain possible.
- The gate covers the `llm` tier only. Curated rows inflected before they were
  authored need the same reading: 1,118 of 6,563 were wrong (`séismes` ← "Faits
  trembler le sol").

## Alternatives rejected
- **More agreement rules.** The set of shapes is open-ended.
- **A deny-list in the corpus lint.** It still ships every shape nobody has
  reported yet.
