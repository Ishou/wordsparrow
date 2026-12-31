package com.bliss.grid.domain.generation

import com.bliss.grid.domain.model.Word

private const val PLURAL_MIN_LENGTH = 4

/** A noun or adjective in the plural; those of two or three letters are fillers no grid does without (ADR-0117). */
internal fun Word.isPlural(): Boolean =
    (pos == "nom" || pos == "adj") &&
        text.length >= PLURAL_MIN_LENGTH &&
        text != lemma &&
        (text.endsWith('S') || text.endsWith('X'))
