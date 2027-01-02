package com.bliss.game.domain

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.doesNotContain
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import io.kotest.property.Arb
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class FriendGroupIdentifiersTest {
    @Test
    fun `a code is drawn at random and reads without ambiguity`() {
        val codes = List(500) { GroupCode.generate().value }

        assertThat(codes.toSet()).hasSize(500)
        assertThat(codes.flatMap { it.toList() }.toSet().filter { it in "01ILO" }).hasSize(0)
    }

    @ParameterizedTest
    @ValueSource(strings = ["", "K7MPQ2XRT", "K7MPQ2XRTHH", "k7mpq2xrth", "K7MPQ2XRT0", "K7MPQ2XRTL", "K7MPQ2XRTH\n"])
    fun `anything else is no code`(raw: String) {
        assertFailure { GroupCode(raw) }.isInstanceOf(IllegalArgumentException::class)
    }

    @Test
    fun `a code never shows when it is printed`() {
        assertThat(GroupCode("K7MPQ2XRTH").toString()).doesNotContain("K7MPQ2XRTH")
    }

    @ParameterizedTest
    @ValueSource(strings = ["Les cousins", "L’été à Œuilly, c'est « génial » !", "👩‍👩‍👧 et 🏳️‍🌈", "1️⃣ 🇫🇷", "يوم سعيد", "x < y & z"])
    fun `a name stays as it was typed`(name: String) {
        assertThat(GroupName.of(name).value).isEqualTo(name)
    }

    @ParameterizedTest
    @ValueSource(
        strings = ["", "   ", "\u00A0\u3000", "\u200B\u2060", "\u202E", "\uFE0F", "\u3164", "\u2800", "\u0301\u0302", "\u0000", "\uD83D"],
    )
    fun `a name that shows nothing is refused`(blank: String) {
        assertFailure { GroupName.of(blank) }.isInstanceOf(IllegalArgumentException::class)
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            " \u202ELéa\n", "L\u200Béa", "Lé\u2066a\u2069", "Léa\uFE0F", "Lé\u200Da", "L\u0000éa", "Léa\uD83D", "Léa\uE000", "Léa\u3164",
            "Le\u200B\u0301a",
        ],
    )
    fun `characters that hide or turn the writing are dropped`(raw: String) {
        assertThat(GroupName.of(raw).value).isEqualTo("Léa")
    }

    @Test
    fun `the name a guest gives is tidied the same way`() {
        assertThat(Pseudonym.tidied(" \u202EMarie\u200B  Lou ")).isEqualTo(Pseudonym("Marie Lou"))
        assertFailure { Pseudonym.tidied("\u200B") }.isInstanceOf(IllegalArgumentException::class)
        assertFailure { Pseudonym.tidied("a".repeat(33)) }.isInstanceOf(IllegalArgumentException::class)
    }

    @Test
    fun `a pseudonym padded with invisible characters is bound by its tidied length, not its raw one`() {
        assertThat(Pseudonym.tidied("A" + "\u200B".repeat(40))).isEqualTo(Pseudonym("A"))
    }

    @Test
    fun `a stored name is read back as it is`() {
        assertThat(GroupName.stored(" Les  cousins ").value).isEqualTo(" Les  cousins ")
    }

    @Test
    fun `accents piled up on one letter stop at two`() {
        assertThat(GroupName.of("x" + "\u0316".repeat(30) + "y").value).isEqualTo("x\u0316\u0316y")
    }

    @Test
    fun `a name is measured in code points, once tidied`() {
        assertThat(GroupName.of("🎂".repeat(40)).value).isEqualTo("🎂".repeat(40))
        assertThat(GroupName.of("e\u0301".repeat(40) + "  ").value).isEqualTo("é".repeat(40))
        assertFailure { GroupName.of("🎂".repeat(41)) }.isInstanceOf(IllegalArgumentException::class)
        assertFailure { GroupName.of("a" + " ".repeat(1_000)) }.isInstanceOf(IllegalArgumentException::class)
    }

    @Test
    fun `a tidied name is tidy`() =
        runBlocking<Unit> {
            val pieces =
                listOf("a", "e", "\u0301", " ", "\u200D", "\uFE0F", "\u200B", "❤", "👩", "\uD83C\uDFFD", "1", "\u20E3", "\u202E", "\uD83D")
            checkAll(2_000, Arb.list(Arb.element(pieces), 0..12).map { "a" + it.joinToString("") }) { raw ->
                val tidied = GroupName.of(raw)
                assertThat(GroupName.of(tidied.value)).isEqualTo(tidied)
            }
        }
}
