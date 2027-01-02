package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.isEqualTo
import io.kotest.property.Arb
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class AuthoredGridNameTest {
    private fun tidied(raw: String): String? = (AuthoredGridName.parse(raw) as AuthoredGridName.Parsed.Accepted).name?.value

    @ParameterizedTest
    @ValueSource(
        strings = [
            "Les 60 ans de Maman", "L’été à Œuilly, c'est « génial » !", "❤️", "❤", "👩‍👩‍👧 et 🏳️‍🌈",
            "👩🏽‍⚕️", "1️⃣ 🇫🇷", "يوم سعيد", "x < y & z",
            // An emoji more recent than the Unicode tables of the server.
            "\uD83E\uDEE9",
        ],
    )
    fun `a name stays as its author typed it`(name: String) {
        assertThat(tidied(name)).isEqualTo(name)
    }

    @Test
    fun `accents are composed and every run of spaces is one`() {
        assertThat(tidied(" \n E\u0301te\u0301\u00A0\t 2026\u2028")).isEqualTo("Été 2026")
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "", "   ", "\u00A0\u3000", "\u200B\u2060", "\u202E", "\uFE0F", "\u200D", "\u3164", "\u2800", "\u0301\u0302", "\u0000", "\uD83D",
            "\uDB40\uDC61",
        ],
    )
    fun `a name that shows nothing is no name`(blank: String) {
        assertThat(tidied(blank)).isEqualTo(null)
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "\u202ELéa", "L\u200Béa", "Lé\u2066a\u2069", "Léa\uFE0F", "Lé\u200Da", "Léa\u200D", "L\u0000éa", "Léa\uD83D",
            "Léa\uE000", "Léa\u3164",
            "Léa\uDB40\uDC61", "Le\u200B\u0301a",
        ],
    )
    fun `characters that hide or turn the writing are dropped`(raw: String) {
        assertThat(tidied(raw)).isEqualTo("Léa")
    }

    @Test
    fun `accents piled up on one letter stop at two`() {
        assertThat(tidied("x" + "\u0316".repeat(30) + "y")).isEqualTo("x\u0316\u0316y")
    }

    @Test
    fun `a name is measured in code points, once tidied`() {
        assertThat(tidied("🎂".repeat(40))).isEqualTo("🎂".repeat(40))
        assertThat(tidied("e\u0301".repeat(40) + "  ")).isEqualTo("é".repeat(40))
        assertThat(AuthoredGridName.parse("🎂".repeat(41))).isEqualTo(AuthoredGridName.Parsed.TooLong)
        assertThat(AuthoredGridName.parse("a".repeat(1_000_000))).isEqualTo(AuthoredGridName.Parsed.TooLong)
    }

    @Test
    fun `a tidied name is tidy`() =
        runBlocking<Unit> {
            val pieces =
                listOf(
                    "a",
                    "e",
                    "\u0301",
                    " ",
                    "\u200D",
                    "\uFE0F",
                    "\u200B",
                    "❤",
                    "👩",
                    "\uD83C\uDFFD",
                    "1",
                    "\u20E3",
                    "\u202E",
                    "\uD83D",
                    "\u3164",
                )
            checkAll(2_000, Arb.list(Arb.element(pieces), 0..12).map { it.joinToString("") }) { raw ->
                tidied(raw)?.let { assertThat(tidied(it)).isEqualTo(it) }
            }
        }
}
