package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isBetween
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import org.junit.jupiter.api.Test
import kotlin.random.Random

class WordAcceptorTest {
    @Test
    fun `accepts returns true on a fresh word with non-themed clue`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val word = Word(text = "MOTS", clues = listOf(WordClue("Paroles")))
        assertThat(acceptor.accepts(word)).isTrue()
    }

    @Test
    fun `accepts returns false on already-placed surface form`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val word = Word(text = "MOTS", clues = listOf(WordClue("Paroles")))
        val clue = acceptor.pickClue(word, Random(0))!!
        acceptor.recordPlacement(word, clue)
        assertThat(acceptor.accepts(word)).isFalse()
    }

    @Test
    fun `accepts returns false on already-placed lemma`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val ours = Word(text = "COURT", lemma = "COURIR", clues = listOf(WordClue("c1")))
        val courait = Word(text = "COURAIT", lemma = "COURIR", clues = listOf(WordClue("c2")))
        val clue = acceptor.pickClue(ours, Random(0))!!
        acceptor.recordPlacement(ours, clue)
        assertThat(acceptor.accepts(courait)).isFalse()
    }

    @Test
    fun `accepts returns false when the only clue is already in the grid`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val mu = Word(text = "MU", clues = listOf(WordClue("Lettre grecque")))
        val nu = Word(text = "NU", clues = listOf(WordClue("Lettre grecque")))
        val clue = acceptor.pickClue(mu, Random(0))!!
        acceptor.recordPlacement(mu, clue)
        assertThat(acceptor.accepts(nu)).isFalse()
        acceptor.removePlacement(mu, clue)
        assertThat(acceptor.accepts(nu)).isTrue()
    }

    @Test
    fun `pickClue skips a clue that differs from a placed one only by case, accent or plural`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        acceptor.recordPlacement(Word(text = "MU", definition = "Lettre grecque"), WordClue("Lettre grecque"))
        val omegas = Word(text = "OMEGAS", clues = listOf(WordClue("LETTRES grecques"), WordClue("Finales chez Homère")))
        repeat(20) {
            assertThat(acceptor.pickClue(omegas, Random(it.toLong()))!!.text).isEqualTo("Finales chez Homère")
        }
    }

    @Test
    fun `theme cap blocks further placements once met`() {
        val themedClue = WordClue("Direction", theme = "compass")
        val w1 = Word(text = "EST", clues = listOf(themedClue))
        val w2 = Word(text = "OUEST", clues = listOf(themedClue))
        val acceptor = WordAcceptor(themeLimits = mapOf("compass" to 1), cooldownPolicy = ClueCooldownPolicy.Inert)
        val clue = acceptor.pickClue(w1, Random(0))!!
        acceptor.recordPlacement(w1, clue)
        // w2's only clue is themed compass; cap is 1 and already used.
        assertThat(acceptor.accepts(w2)).isFalse()
    }

    @Test
    fun `pickClue returns null when no clue is usable due to cooldown`() {
        val word = Word(text = "EST", clues = listOf(WordClue("verb"), WordClue("compass", theme = "compass")))
        val policy = ClueCooldownPolicy.fromSet(setOf(ClueId("EST", "verb"), ClueId("EST", "compass")))
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = policy)
        assertThat(acceptor.pickClue(word, Random(0))).isNull()
    }

    @Test
    fun `pickClue prefers non-themed clue`() {
        val word =
            Word(
                text = "EST",
                clues = listOf(WordClue("compass", theme = "compass"), WordClue("verb")),
            )
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        repeat(20) {
            val clue = acceptor.pickClue(word, Random(it.toLong()))!!
            assertThat(clue.text).isEqualTo("verb") // always the non-themed one
        }
    }

    @Test
    fun `removePlacement undoes recordPlacement`() {
        val word = Word(text = "MOTS", clues = listOf(WordClue("Paroles")))
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val clue = acceptor.pickClue(word, Random(0))!!
        acceptor.recordPlacement(word, clue)
        assertThat(acceptor.accepts(word)).isFalse()
        acceptor.removePlacement(word, clue)
        assertThat(acceptor.accepts(word)).isTrue()
    }

    @Test
    fun `placing a surface blocks a different surface that shares a secondary lemma`() {
        // LIE carries lemmas {LIE (noun), LIER (verb)}; LIA carries {LIER}. The loader's
        // single-lemma merge keeps only LIE for the surface LIE, so without SurfaceLemmas
        // the shared LIER is invisible and both forms slip onto one grid (the reported bug).
        val surfaceLemmas =
            SurfaceLemmas.fromMap(
                mapOf(
                    "LIE" to setOf("LIE", "LIER"),
                    "LIA" to setOf("LIER"),
                ),
            )
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert, surfaceLemmas = surfaceLemmas)
        val lie = Word(text = "LIE", lemma = "LIE", clues = listOf(WordClue("Dépôt au fond du vin")))
        val lia = Word(text = "LIA", lemma = "LIER", clues = listOf(WordClue("Attacha jadis")))
        acceptor.recordPlacement(lie, acceptor.pickClue(lie, Random(0))!!)
        assertThat(acceptor.accepts(lia)).isFalse()
    }

    @Test
    fun `secondary-lemma block clears once the placement is removed`() {
        val surfaceLemmas =
            SurfaceLemmas.fromMap(
                mapOf(
                    "ES" to setOf("ES", "ETRE"),
                    "ETE" to setOf("ETE", "ETRE"),
                ),
            )
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert, surfaceLemmas = surfaceLemmas)
        val es = Word(text = "ES", lemma = "ETRE", clues = listOf(WordClue("Existes")))
        val ete = Word(text = "ETE", lemma = "ETE", clues = listOf(WordClue("Saison chaude")))
        val clue = acceptor.pickClue(es, Random(0))!!
        acceptor.recordPlacement(es, clue)
        assertThat(acceptor.accepts(ete)).isFalse()
        acceptor.removePlacement(es, clue)
        assertThat(acceptor.accepts(ete)).isTrue()
    }

    @Test
    fun `two placements sharing a lemma both must be removed before it unblocks`() {
        // Multiset rollback: A and B both contribute LIER; removing one keeps LIER blocked.
        val surfaceLemmas =
            SurfaceLemmas.fromMap(
                mapOf(
                    "LIA" to setOf("LIER"),
                    "LIE" to setOf("LIER"),
                    "LIER" to setOf("LIER"),
                ),
            )
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert, surfaceLemmas = surfaceLemmas)
        val a = Word(text = "LIA", lemma = "LIER", clues = listOf(WordClue("Attacha jadis")))
        val b = Word(text = "LIE", lemma = "LIER", clues = listOf(WordClue("Noue")))
        val probe = Word(text = "LIER", lemma = "LIER", clues = listOf(WordClue("Attacher")))
        val clueA = acceptor.pickClue(a, Random(0))!!
        val clueB = acceptor.pickClue(b, Random(0))!!
        acceptor.recordPlacement(a, clueA)
        acceptor.recordPlacement(b, clueB)
        assertThat(acceptor.accepts(probe)).isFalse()
        acceptor.removePlacement(a, clueA)
        assertThat(acceptor.accepts(probe)).isFalse()
        acceptor.removePlacement(b, clueB)
        assertThat(acceptor.accepts(probe)).isTrue()
    }

    @Test
    fun `inert surfaceLemmas reproduces single-lemma dedup`() {
        // Default (empty) seam: only the surface's own Word.lemma dedups, so LIA and LIE
        // with distinct lemmas both place — the legacy behavior, unchanged.
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val lie = Word(text = "LIE", lemma = "LIE", clues = listOf(WordClue("Dépôt au fond du vin")))
        val lia = Word(text = "LIA", lemma = "LIER", clues = listOf(WordClue("Attacha jadis")))
        acceptor.recordPlacement(lie, acceptor.pickClue(lie, Random(0))!!)
        assertThat(acceptor.accepts(lia)).isTrue()
    }

    @Test
    fun `themeUsedView reflects theme placements`() {
        val themedClue = WordClue("Direction", theme = "compass")
        val word = Word(text = "EST", clues = listOf(themedClue))
        val acceptor = WordAcceptor(themeLimits = mapOf("compass" to 5), cooldownPolicy = ClueCooldownPolicy.Inert)
        acceptor.recordPlacement(word, acceptor.pickClue(word, Random(0))!!)
        assertThat(acceptor.themeUsedView["compass"]).isEqualTo(1)
    }

    private val steakPlain = WordClue("Viande")
    private val steakPlayful = WordClue("Bleu, il saigne", theme = Themes.PLAYFUL)
    private val steak = Word(text = "STEAK", clues = listOf(steakPlain, steakPlayful))

    private fun rotating(vararg daysSinceShown: Pair<WordClue, Long>) =
        WordAcceptor(
            themeLimits = mapOf(Themes.PLAYFUL to 1),
            cooldownPolicy =
                ClueCooldownPolicy.fromSet(
                    emptySet(),
                    daysSinceShown = daysSinceShown.associate { (clue, days) -> ClueId("STEAK", clue.text) to days },
                ),
        )

    private fun WordAcceptor.picks(word: Word): Set<WordClue> = (0 until 40).mapTo(HashSet()) { pickClue(word, Random(it))!! }

    @Test
    fun `a rested playful clue waits for the plain clue shown longer ago`() {
        assertThat(rotating(steakPlayful to 30, steakPlain to 60).picks(steak)).isEqualTo(setOf(steakPlain))
        assertThat(rotating(steakPlayful to 60, steakPlain to 30).picks(steak)).isEqualTo(setOf(steakPlayful))
    }

    @Test
    fun `a clue never shown comes before any other`() {
        assertThat(rotating(steakPlayful to 90).picks(steak)).isEqualTo(setOf(steakPlain))
    }

    @Test
    fun `between clues shown equally long ago the playful one comes first, until the cap is met`() {
        val acceptor = rotating()
        val vie = Word(text = "VIE", clues = listOf(WordClue("Existence"), WordClue("Nul n'en sort vivant", theme = Themes.PLAYFUL)))
        assertThat(acceptor.picks(steak)).isEqualTo(setOf(steakPlayful))

        acceptor.recordPlacement(steak, steakPlayful)

        assertThat(acceptor.picks(vie)).isEqualTo(setOf(WordClue("Existence")))
    }

    @Test
    fun `a rare word stays rare under its playful clue`() {
        val limits = mapOf(Themes.RARE to 1, Themes.PLAYFUL to 9)
        val wit = WordClue("wit", theme = Themes.PLAYFUL)
        val rare = Word("AAA", listOf(WordClue("rare a", theme = Themes.RARE), wit))
        val otherRare = Word("BBB", listOf(WordClue("rare b", theme = Themes.RARE), wit.copy(text = "wit b")))
        val homograph = Word("CCC", listOf(WordClue("rare c", theme = Themes.RARE), WordClue("plain c"), wit.copy(text = "wit c")))
        val acceptor = WordAcceptor(themeLimits = limits, cooldownPolicy = ClueCooldownPolicy.Inert)

        acceptor.recordPlacement(rare, wit)
        assertThat(acceptor.themeUsedView).isEqualTo(mapOf(Themes.PLAYFUL to 1, Themes.RARE to 1))
        assertThat(acceptor.accepts(otherRare)).isFalse()
        assertThat(acceptor.accepts(homograph)).isTrue()

        acceptor.removePlacement(rare, wit)
        assertThat(acceptor.themeUsedView).isEqualTo(emptyMap())
        assertThat(acceptor.accepts(otherRare)).isTrue()
    }

    @Test
    fun `an obscure word is banned by its own cap under any clue, and counts as rare`() {
        val wit = WordClue("wit", theme = Themes.PLAYFUL)
        val obscure = Word("AAA", listOf(WordClue("obscure a", theme = Themes.OBSCURE), wit))
        val homograph = Word("BBB", listOf(WordClue("obscure b", theme = Themes.OBSCURE), WordClue("plain b")))
        val daily = WordAcceptor(themeLimits = mapOf(Themes.OBSCURE to 0), cooldownPolicy = ClueCooldownPolicy.Inert)
        assertThat(daily.accepts(obscure)).isFalse()
        assertThat(daily.accepts(homograph)).isTrue()
        assertThat(daily.pickClue(homograph, Random(0))).isEqualTo(WordClue("plain b"))

        val onDemand = WordAcceptor(themeLimits = mapOf(Themes.RARE to 1), cooldownPolicy = ClueCooldownPolicy.Inert)
        onDemand.recordPlacement(obscure, wit)
        assertThat(onDemand.accepts(Word("CCC", "rare c", theme = Themes.RARE))).isFalse()

        onDemand.removePlacement(obscure, wit)
        onDemand.recordPlacement(homograph, homograph.clues.last())
        assertThat(onDemand.themeUsedView).isEqualTo(emptyMap())
        onDemand.removePlacement(homograph, homograph.clues.last())
        onDemand.recordPlacement(homograph, homograph.clues.first())
        assertThat(onDemand.themeUsedView).isEqualTo(mapOf(Themes.OBSCURE to 1, Themes.RARE to 1))
    }

    @Test
    fun `without a history playful and plain clues are drawn alike`() {
        val acceptor =
            WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.fromSet(setOf(ClueId("VIE", "Existence"))))
        assertThat(acceptor.picks(steak)).isEqualTo(setOf(steakPlain, steakPlayful))
    }

    @Test
    fun `two answers of the same genre never share a grid, however their clues are worded`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val mu = Word(text = "MU", clues = listOf(WordClue("Lettre grecque", genre = "greek")))
        val psi = Word(text = "PSI", clues = listOf(WordClue("Grecque en trident", theme = Themes.PLAYFUL, genre = "greek")))
        val clue = acceptor.pickClue(mu, Random(0))!!

        acceptor.recordPlacement(mu, clue)
        assertThat(acceptor.accepts(psi)).isFalse()

        acceptor.removePlacement(mu, clue)
        assertThat(acceptor.accepts(psi)).isTrue()
    }

    @Test
    fun `a word whose genre is taken falls back to a clue outside the genre`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        acceptor.recordPlacement(Word(text = "MU", definition = "Lettre grecque"), WordClue("Lettre grecque", genre = "greek"))
        val nu = Word(text = "NU", clues = listOf(WordClue("Treizième lettre grecque", genre = "greek"), WordClue("Sans vêtement")))

        repeat(20) { assertThat(acceptor.pickClue(nu, Random(it))!!.text).isEqualTo("Sans vêtement") }
    }

    @Test
    fun `different genres do not block each other`() {
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        acceptor.recordPlacement(Word(text = "MU", definition = "Lettre grecque"), WordClue("Lettre grecque", genre = "greek"))

        assertThat(acceptor.accepts(Word(text = "FE", clues = listOf(WordClue("Symbole du fer", genre = "chem"))))).isTrue()
    }

    @Test
    fun `pickClue leans towards the shorter clue without dropping the longer one`() {
        val word = Word(text = "REPU", clues = listOf(WordClue("Assouvi après le festin"), WordClue("Rassasié")))
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val random = Random(1)
        val short = (1..400).count { acceptor.pickClue(word, random)!!.text == "Rassasié" }
        assertThat(short).isBetween(260, 340)
    }
}
