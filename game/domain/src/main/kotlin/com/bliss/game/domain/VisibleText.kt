package com.bliss.game.domain

import java.text.Normalizer

/** One line of text in which everything shows, as for the name of a player's grid (ADR-0132 §1). */
internal object VisibleText {
    fun tidy(raw: String): String {
        val points = raw.codePoints().toArray()
        val visible = points.filterIndexed { index, _ -> shows(points, index) }.toIntArray()
        return Normalizer
            .normalize(String(visible, 0, visible.size), Normalizer.Form.NFC)
            .replace(PILED_MARKS, "$1")
            .replace(SPACES, " ")
            .trim()
    }

    private fun shows(
        points: IntArray,
        index: Int,
    ): Boolean {
        val point = points[index]
        val before = points.getOrNull(index - 1)
        return when {
            Character.isWhitespace(point) -> true
            point == EMOJI_STYLE -> before != null && Character.isEmoji(before)
            point == JOINER -> index > 0 && endsEmoji(points, index - 1) && startsEmoji(points, index + 1)
            // An emoji newer than this JVM is unassigned, yet its place was reserved.
            Character.isExtendedPictographic(point) -> true
            else -> Character.getType(point).toByte() !in HIDDEN_TYPES && BLANKS.none { point in it }
        }
    }

    private fun startsEmoji(
        points: IntArray,
        index: Int,
    ): Boolean = points.getOrNull(index)?.let(Character::isExtendedPictographic) == true

    private fun endsEmoji(
        points: IntArray,
        index: Int,
    ): Boolean =
        when (val point = points[index]) {
            EMOJI_STYLE -> shows(points, index)
            else -> Character.isExtendedPictographic(point) || Character.isEmojiModifier(point)
        }

    private const val EMOJI_STYLE: Int = 0xFE0F
    private const val JOINER: Int = 0x200D
    private val SPACES = Regex("[\\s\\p{Z}]+")
    private val PILED_MARKS = Regex("(\\p{M}{2})\\p{M}+")
    private val HIDDEN_TYPES =
        setOf(Character.CONTROL, Character.FORMAT, Character.SURROGATE, Character.PRIVATE_USE, Character.UNASSIGNED)

    // Letters and marks by type, yet drawn as nothing: fillers, the empty braille cell, variation selectors.
    private val BLANKS =
        listOf(
            0x034F..0x034F,
            0x115F..0x1160,
            0x17B4..0x17B5,
            0x180B..0x180F,
            0x2800..0x2800,
            0x3164..0x3164,
            0xFE00..0xFE0E,
            0xFFA0..0xFFA0,
            0xE0100..0xE01EF,
        )
}
