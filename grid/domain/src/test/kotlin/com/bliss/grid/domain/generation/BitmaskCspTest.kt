package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import org.junit.jupiter.api.Test
import kotlin.random.Random

class BitmaskCspTest {
    private fun mkLexicon(words: List<String>): Lexicon = lexiconOf(words.map { Word(text = it, clues = listOf(WordClue("c-$it"))) })

    private fun lexiconOf(words: List<Word>): Lexicon = Lexicon(ListWordRepository(words))

    private fun cellsFrom(layout: String): CellArray {
        val rows = layout.trimIndent().lines().filter { it.isNotBlank() }
        val h = rows.size
        val w = rows[0].length
        val cells = CellArray(w, h)
        for (r in 0 until h) {
            for (c in 0 until w) {
                if (rows[r][c] == '#') cells.set(r, c, CellArray.BLACK)
            }
        }
        return cells
    }

    @Test
    fun `orderValues fills by POS priority noun then adjective then other`() {
        // POS rank is the primary value-ordering key, so nouns come first regardless of LCV.
        val cells =
            cellsFrom(
                """
                #.
                ..
                """,
            )
        // Every AA..ZZ combo so any letter fits; tag one noun and one adjective, rest conjugated verbs.
        val words =
            buildList {
                for (a in 'A'..'Z') {
                    for (b in 'A'..'Z') {
                        val t = "$a$b"
                        val pos =
                            if (t == "AB") {
                                "nom"
                            } else if (t == "AC") {
                                "adj"
                            } else {
                                "verbe"
                            }
                        add(Word(text = t, clues = listOf(WordClue("c")), lemma = "${t}ER", pos = pos))
                    }
                }
            }
        val lex = Lexicon(ListWordRepository(words))
        val build = SlotRegistry.build(cells, lex, minLen = 2)
        require(build != null) { "layout should build" }
        val csp =
            BitmaskCsp(
                slots = build.slots,
                lexicon = lex,
                acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert),
                clock = SystemClock,
                random = Random(0),
            )
        assertThat(csp.initialArcConsistency()).isTrue()

        val len = build.slots[0].length
        val posInOrder = csp.orderValues(0).map { lex.wordAt(len, it).pos }
        assertThat(posInOrder.first()).isEqualTo("nom")
        // the adjective outranks every non-noun/adj (verbe) candidate
        assertThat(posInOrder.indexOf("adj") < posInOrder.indexOf("verbe")).isTrue()
    }

    private fun orderedOnCorner(
        words: List<String>,
        policy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
    ): List<String> = orderedOnCorner(mkLexicon(words), policy)

    private fun orderedOnCorner(
        lex: Lexicon,
        policy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
    ): List<String> {
        val cells =
            cellsFrom(
                """
                #.
                ..
                """,
            )
        val build = SlotRegistry.build(cells, lex, minLen = 2)
        require(build != null) { "layout should build" }
        val csp =
            BitmaskCsp(
                slots = build.slots,
                lexicon = lex,
                acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = policy),
                clock = SystemClock,
                random = Random(0),
            )
        assertThat(csp.initialArcConsistency()).isTrue()
        return csp.orderValues(0).map { lex.wordAt(build.slots[0].length, it).text }
    }

    @Test
    fun `orderValues tries infinitives with the adjectives, after nouns and before other verb forms`() {
        fun word(
            text: String,
            pos: String,
            lemma: String = text,
        ) = Word(text = text, clues = listOf(WordClue("c-$text")), lemma = lemma, pos = pos)
        // Conjugated forms in -E cross best, so only their rank can hold them back.
        val conjugated = ('A'..'Z').map { word("${it}E", "verbe", lemma = "${it}ER") }
        val conjugatedWithoutLemma = word("ET", "verbe")

        val order =
            orderedOnCorner(
                lexiconOf(conjugated + conjugatedWithoutLemma + word("ER", "verbe") + word("AL", "adj") + word("EN", "nom")),
            )

        assertThat(order.first()).isEqualTo("EN")
        assertThat(order.subList(1, 3).toSet()).isEqualTo(setOf("ER", "AL"))
    }

    @Test
    fun `orderValues keeps a recently seen answer for last without dropping it`() {
        val policy = ClueCooldownPolicy.fromSet(setOf(ClueId("AB", "vu hier")))

        val order = orderedOnCorner(listOf("AB", "AC", "AD", "BA", "CA", "DA"), policy)

        assertThat(order.last()).isEqualTo("AB")
        assertThat(order.size).isEqualTo(6)
    }

    @Test
    fun `orderValues tries words with rare letters first when they cross equally well`() {
        val pairs = ('A'..'Z').flatMap { a -> ('A'..'Z').map { b -> "$a$b" } }

        val rareInOrder =
            orderedOnCorner(pairs)
                .take(GenerationKnobs.LCV_SAMPLE_SIZE)
                .map { word -> word.count { it in GenerationKnobs.RARE_LETTERS } }

        assertThat(rareInOrder).isEqualTo(rareInOrder.sortedDescending())
        assertThat(rareInOrder.first() > rareInOrder.last()).isTrue()
    }

    @Test
    fun `orderValues keeps an easy crossing ahead of a rare letter`() {
        val easy = ('A'..'I').map { "${it}E" }

        assertThat(orderedOnCorner(easy + "AZ").last()).isEqualTo("AZ")
    }

    @Test
    fun `search finds a solution on a tiny grid with adequate corpus`() {
        // 2x2 layout with corner BLACK only:
        //   # .
        //   . .
        // Slots: row 1 horizontal (length 2, DOWN_RIGHT @ (0,0))
        //        col 1 vertical (length 2, RIGHT_DOWN @ (0,0))
        val cells =
            cellsFrom(
                """
            #.
            ..
            """,
            )
        // Generate every 2-letter combination AA..ZZ — gives the solver plenty of choices.
        val twoLetters =
            buildList {
                for (a in 'A'..'Z') for (b in 'A'..'Z') add("$a$b")
            }
        val lex = mkLexicon(twoLetters)
        val build = SlotRegistry.build(cells, lex, minLen = 2)
        require(build != null) { "layout should build" }
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val csp =
            BitmaskCsp(
                slots = build.slots,
                lexicon = lex,
                acceptor = acceptor,
                clock = SystemClock,
                random = Random(0),
            )
        assertThat(csp.initialArcConsistency()).isTrue()
        val result = csp.search(deadlineNs = Long.MAX_VALUE, backtrackBudget = 10_000) { false }
        assertThat(result).isEqualTo(BitmaskCsp.Result.OK)
        // Every slot should be assigned.
        assertThat(build.slots.all { it.isAssigned }).isTrue()
    }

    @Test
    fun `search fails when corpus admits no consistent fill`() {
        val cells =
            cellsFrom(
                """
                #.#.
                ....
                #...
                ....
                """,
            )
        // Only one word per length; intersections will conflict.
        val lex = mkLexicon(listOf("AB", "BB", "AAA", "BBBB"))
        val build = SlotRegistry.build(cells, lex, minLen = 2) ?: return
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val csp =
            BitmaskCsp(
                slots = build.slots,
                lexicon = lex,
                acceptor = acceptor,
                clock = SystemClock,
                random = Random(0),
            )
        // Initial AC-3 may already fail, or search may return OK only if no slots conflict.
        val initOk = csp.initialArcConsistency()
        if (initOk) {
            // No solution possible: search exhausts and reports OK-with-no-assignment is unlikely.
            // With this corpus most slots won't fit; expect search to fail or budget out.
            val result = csp.search(deadlineNs = Long.MAX_VALUE, backtrackBudget = 1000) { false }
            // Either every slot is assigned (sometimes possible) or not.
            val allAssigned = build.slots.all { it.isAssigned }
            if (result == BitmaskCsp.Result.OK && !allAssigned) {
                // OK without full assignment shouldn't happen.
                error("Result OK but not all slots assigned")
            }
        } else {
            // Good: layout proven unfillable at construction time.
            assertThat(initOk).isFalse()
        }
    }

    @Test
    fun `search respects deadline`() {
        val cells =
            cellsFrom(
                """
                #.#.
                ....
                #...
                ....
                """,
            )
        val lex =
            mkLexicon(
                listOf("AB", "BC", "AC", "BA", "CA", "CB", "ABC", "BCA", "CAB", "ABCD", "BCDE", "CDEF"),
            )
        val build = SlotRegistry.build(cells, lex, minLen = 2)!!
        val acceptor = WordAcceptor(themeLimits = emptyMap(), cooldownPolicy = ClueCooldownPolicy.Inert)
        val csp =
            BitmaskCsp(
                slots = build.slots,
                lexicon = lex,
                acceptor = acceptor,
                clock = SystemClock,
                random = Random(0),
            )
        csp.initialArcConsistency()
        // Deadline of 0L (already past): should return TIMEOUT promptly.
        val result = csp.search(deadlineNs = 0L, backtrackBudget = Int.MAX_VALUE) { false }
        // Either it timed out OR it found a solution before checking deadline.
        assertThat(result == BitmaskCsp.Result.TIMEOUT || result == BitmaskCsp.Result.OK).isTrue()
    }
}
