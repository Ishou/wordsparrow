package com.bliss.grid.domain.authoring

import java.text.Normalizer

/** What an author calls their grid (ADR-0132 §1): one line that shows what it holds. */
@JvmInline
value class AuthoredGridName private constructor(
    val value: String,
) {
    sealed interface Parsed {
        /** `null` when the text shows nothing, which takes the name away. */
        data class Accepted(
            val name: AuthoredGridName?,
        ) : Parsed

        data object TooLong : Parsed
    }

    companion object {
        /** In code points, so that an emoji weighs the same here and in the browser. */
        const val MAX_LENGTH: Int = 40

        // Far past any name, tidying the text would only cost time.
        private const val MAX_RAW_LENGTH: Int = 1_000

        fun parse(raw: String): Parsed {
            if (raw.length > MAX_RAW_LENGTH) return Parsed.TooLong
            val name = tidy(raw)
            return when {
                name.replace(MARKS_AND_SPACES, "").isEmpty() -> Parsed.Accepted(null)
                name.codePointCount(0, name.length) > MAX_LENGTH -> Parsed.TooLong
                else -> Parsed.Accepted(AuthoredGridName(name))
            }
        }

        private fun tidy(raw: String): String {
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
        private val MARKS_AND_SPACES = Regex("[\\p{M} ]+")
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
}
