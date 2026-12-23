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
- **A refused clue returns only when rewritten for its exact surface** and
  checked in that form. Nothing inflects it afterwards.
- **Opt-in until refilled.** `assemble_corpus.py --refused-out <path>` enables the
  gate and lists the refused rows, flagging words left without a clue. The gate
  becomes the default once those words are refilled.

## Evidence
Verdicts are a model's reading, pending a maintainer pass on the same samples.

| Sample | Clues | Wrong |
|---|---|---|
| Stratified, 30 per shape: errors caught by the gate | 85 | 0 missed |
| Admitted shapes, first holdout | 400 | 2, both now refused |
| Gate output, second holdout | 300 | 3 (2 agreement, 1 factual) |

The second holdout bounds the error rate below roughly 3 % (95 %). It does not
establish the 1 % target.

## Consequences
- An unforeseen shape costs vocabulary, not a wrong clue on a grid.
- About 21 % of inflated clues are refused, most of them correct, leaving some 15 %
  of clued words without a clue. Enabling the gate before the refill would starve
  the generator.
- Shape says nothing about sense: factual errors, dull clues and noun-gender
  mismatches (`pêcheuses` ← "Hommes à la ligne") remain possible.

## Alternatives rejected
- **More agreement rules.** The set of shapes is open-ended.
- **A deny-list in the corpus lint.** It still ships every shape nobody has
  reported yet.
