package com.bliss.grid.domain.generation

import com.bliss.grid.domain.model.Word

private const val LONG_CONJUGATION_MIN_LENGTH = 6

private val PLAIN_ENDINGS =
    listOf("E", "ES", "EE", "EES", "ANT", "I", "IE", "IS", "IES", "U", "UE", "US", "UES", "TS")

private val FINITE_ENDINGS = listOf("AI", "AIS")

/** A long verb form other than a base form, a participle or a present singular in -e; printed grids hardly use them (ADR-0117). */
internal fun Word.isLongConjugation(): Boolean =
    pos == "verbe" &&
        text.length >= LONG_CONJUGATION_MIN_LENGTH &&
        text != lemma &&
        (PLAIN_ENDINGS.none(text::endsWith) || FINITE_ENDINGS.any(text::endsWith))

private val INFINITIVE_ENDINGS = listOf("ER", "IR", "RE")

/** The ending is checked too: a verb row without a lemma has its own text as lemma, whatever its form. */
internal fun Word.isInfinitive(): Boolean = pos == "verbe" && text == lemma && INFINITIVE_ENDINGS.any(text::endsWith)
