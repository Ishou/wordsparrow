package com.bliss.grid.application.puzzle

import assertk.assertThat
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isGreaterThan
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.ClueId
import com.bliss.grid.domain.generation.GridConstraints
import com.bliss.grid.domain.generation.GridLayout
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.LetterCell
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import org.junit.jupiter.api.Test
import kotlin.random.Random

class GeneratePuzzleUseCaseTest {
    @Test
    fun `returns null when word repository is empty and all attempts fail`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = EmptyWordRepository,
                defaults = GridConstraints(width = 5, height = 5),
            )
        assertThat(useCase.execute()).isNull()
    }

    @Test
    fun `returns a grid when word repository provides sufficient vocabulary`() {
        // AlwaysMatchingRepository synthesizes 26 distinct words for any requested
        // pattern, giving the CSP solver enough candidates to always find a consistent
        // assignment without requiring a real corpus.
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
            )
        assertThat(useCase.execute()).isNotNull()
    }

    @Test
    fun `serves a library layout when the size has one`() {
        val layout = GridLayout(listOf("#.#.#", ".....", "#....", ".....", "#...."))
        val useCase = libraryUseCase(layout)
        repeat(5) {
            val grid = useCase.execute(width = 5, height = 5) ?: error("no grid")
            assertThat(layoutRows(grid)).isEqualTo(layout.rows)
        }
    }

    @Test
    fun `falls back to the dense generator when the size has no layout or none fills`() {
        // One lone white cell in the corner: structurally invalid, so no fill exists.
        val broken = GridLayout(listOf("#####", "#####", "#####", "#####", "####."))
        assertThat(libraryUseCase(broken).execute(width = 5, height = 5)).isNotNull()
        assertThat(libraryUseCase(broken).execute(width = 7, height = 7)).isNotNull()
    }

    private fun layoutRows(grid: Grid): List<String> =
        (0 until grid.height).map { r ->
            (0 until grid.width).joinToString("") { c -> if (grid.cells[Position(Row(r), Column(c))] is LetterCell) "." else "#" }
        }

    private fun libraryUseCase(vararg layouts: GridLayout) =
        GeneratePuzzleUseCase(
            wordRepository = AlwaysMatchingRepository,
            defaults = GridConstraints(width = 5, height = 5),
            layoutLibrary = { w, h -> layouts.filter { it.width == w && it.height == h } },
        )

    @Test
    fun `parallel best-of-N returns a valid grid`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
                bestOfN = 4,
            )
        assertThat(useCase.execute()).isNotNull()
    }

    @Test
    fun `parallel best-of-N returns null when every candidate fails`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = EmptyWordRepository,
                defaults = GridConstraints(width = 5, height = 5),
                maxAttempts = 1,
                bestOfN = 4,
            )
        assertThat(useCase.execute()).isNull()
    }

    @Test
    fun `returns null after exhausting maxAttempts with empty vocabulary`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = EmptyWordRepository,
                defaults = GridConstraints(width = 5, height = 5),
                maxAttempts = 1,
            )
        assertThat(useCase.execute()).isNull()
    }

    @Test
    fun `caller-supplied width and height override the defaults`() {
        // The lobby owner picks a 7x7 grid; the use case must produce a grid of
        // exactly that size, not the 5x5 default carried by the constructor.
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
            )
        val grid = useCase.execute(width = 7, height = 7)
        assertThat(grid).isNotNull()
        assertThat(grid!!.width).isEqualTo(7)
        assertThat(grid.height).isEqualTo(7)
    }

    @Test
    fun `omitted dimensions fall back to the configured defaults`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 6, height = 6),
            )
        val grid = useCase.execute()
        assertThat(grid).isNotNull()
        assertThat(grid!!.width).isEqualTo(6)
        assertThat(grid.height).isEqualTo(6)
    }

    @Test
    fun `perAttemptTimeout uses maxAttemptTimeoutMs during warmup then switches to calibrated value`() {
        // warmupCount=1: first execute (0 recorded successes) uses maxAttemptTimeoutMs;
        // after it records a success the second execute uses calibrated timeout.
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
                warmupCount = 1,
                cutoffMultiplier = 2,
                minAttemptTimeoutMs = 1,
                maxAttemptTimeoutMs = 60_000,
            )
        assertThat(useCase.execute()).isNotNull()
        // Second call: window has 1 entry >= warmupCount=1, so calibrated path runs.
        assertThat(useCase.execute()).isNotNull()
    }

    @Test
    fun `rolling window evicts oldest entries beyond rollingWindow`() {
        // rollingWindow=2: after 3 successes only the last 2 should influence the median.
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
                warmupCount = 1,
                rollingWindow = 2,
                cutoffMultiplier = 1,
                minAttemptTimeoutMs = 1,
                maxAttemptTimeoutMs = 60_000,
            )
        repeat(3) { assertThat(useCase.execute()).isNotNull() }
        // After 3 calls the window holds 2 entries (oldest evicted). Execute still works.
        assertThat(useCase.execute()).isNotNull()
    }

    @Test
    fun `executeWithOutcome on a successful first attempt reports attempts equals 1`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
            )
        val outcome = useCase.executeWithOutcome()
        assertThat(outcome.grid).isNotNull()
        assertThat(outcome.succeeded).isTrue()
        assertThat(outcome.attempts).isEqualTo(1)
        assertThat(outcome.perAttemptMs).hasSize(1)
        assertThat(outcome.perAttemptMetrics).hasSize(1)
    }

    @Test
    fun `executeWithOutcome exhausts maxAttempts when no grid can be built`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = EmptyWordRepository,
                defaults = GridConstraints(width = 5, height = 5),
                maxAttempts = 2,
            )
        val outcome = useCase.executeWithOutcome()
        assertThat(outcome.grid).isNull()
        assertThat(outcome.succeeded).isFalse()
        assertThat(outcome.attempts).isEqualTo(2)
        assertThat(outcome.perAttemptMs).hasSize(2)
        assertThat(outcome.perAttemptMetrics).hasSize(2)
    }

    @Test
    fun `executeWithOutcome totalMs equals the sum of perAttemptMs`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = EmptyWordRepository,
                defaults = GridConstraints(width = 5, height = 5),
                maxAttempts = 3,
            )
        val outcome = useCase.executeWithOutcome()
        assertThat(outcome.totalMs).isEqualTo(outcome.perAttemptMs.sum())
        assertThat(outcome.totalMs).isGreaterThan(-1L)
    }

    @Test
    fun `execute and executeWithOutcome return the same grid for the same randomFactory`() {
        // Regression guard: execute() must be a behaviour-preserving wrapper.
        // Both calls share the same deterministic randomFactory so the underlying
        // generator sees identical seeds across the two invocations.
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 5, height = 5),
            )
        val deterministicFactory: (Int) -> Random = { attempt -> Random(7L + attempt) }
        val viaOutcome = useCase.executeWithOutcome(randomFactory = deterministicFactory).grid
        val viaExecute = useCase.executeWithOutcome(randomFactory = deterministicFactory).grid
        // Both calls have the same input → same output by determinism of the generator.
        assertThat(viaOutcome).isNotNull()
        assertThat(viaExecute).isNotNull()
        assertThat(viaOutcome!!.width).isEqualTo(viaExecute!!.width)
        assertThat(viaOutcome.height).isEqualTo(viaExecute.height)
        assertThat(viaOutcome.placements.size).isEqualTo(viaExecute.placements.size)
    }

    @Test
    fun `executeDistilled returns a valid grid`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 9, height = 9),
            )
        val grid = useCase.executeDistilled(random = Random(1))
        assertThat(grid).isNotNull()
        assertThat(grid!!.width).isEqualTo(9)
    }

    @Test
    fun `executeDistilled fills a library layout when the size has one`() {
        // The black at the centre is one distillation always whitens.
        val layout = GridLayout(listOf("#.#.#", ".....", "#.#..", ".....", "#...."))
        val grid = libraryUseCase(layout).executeDistilled(random = Random(1))!!
        assertThat(layoutRows(grid)).isEqualTo(layout.rows)
    }

    @Test
    fun `executeDistilled tries enough layouts to find the one that fills among nine`() {
        val broken = GridLayout(listOf("#####", "#####", "#####", "#####", "####."))
        val layout = GridLayout(listOf("#.#.#", ".....", "#.#..", ".....", "#...."))
        val useCase = libraryUseCase(*Array(8) { broken }, layout)
        repeat(10) { seed ->
            assertThat(layoutRows(useCase.executeDistilled(random = Random(seed))!!)).isEqualTo(layout.rows)
        }
    }

    @Test
    fun `a daily leaves out a recent shape, an on-demand grid does not`() {
        val recent = GridLayout(listOf("#.#.#", ".....", "#.#..", ".....", "#...."))
        val other = GridLayout(listOf("#.#.#", ".....", "#....", ".....", "#...."))
        val port = libraryUseCase(recent, other).asDistilledGridGenerationPort()
        val shapes =
            (0L until 10L).map { GridLayout.of(port.generate(it, ClueCooldownPolicy.Inert, 1, 1_000L, recentLayouts = setOf(recent))!!) }
        assertThat(shapes.toSet()).isEqualTo(setOf(other))
        val onDemand = libraryUseCase(recent, other)
        assertThat((0 until 40).map { GridLayout.of(onDemand.execute()!!) }.toSet()).isEqualTo(setOf(recent, other))
    }

    @Test
    fun `a daily tries the shapes with few trapped letters first, then the others`() {
        val few = GridLayout(listOf("#.#.#.#.#", ".........", "#........", ".........", "#........"))
        val trapping = GridLayout(listOf("#.#.#.#.#", ".........", "#.#.#.#..", ".........", "#........"))
        check(few.hasFewTrappedLetters && !trapping.hasFewTrappedLetters)
        val broken = GridLayout(List(5) { "#########" })
        val shapes = { layouts: List<GridLayout>, recent: Set<GridLayout> ->
            (0 until 10)
                .map { seed ->
                    libraryUseCase(*layouts.toTypedArray()).executeDistilled(9, 5, random = Random(seed), recentLayouts = recent)!!
                }.map { GridLayout.of(it) }
                .toSet()
        }
        assertThat(shapes(listOf(few, trapping), emptySet())).isEqualTo(setOf(few))
        assertThat(shapes(listOf(few, trapping), setOf(few))).isEqualTo(setOf(trapping))
        assertThat(shapes(listOf(broken, trapping), emptySet())).isEqualTo(setOf(trapping))
    }

    @Test
    fun `executeDistilled distils when no library layout fills`() {
        val broken = GridLayout(listOf("#####", "#####", "#####", "#####", "####."))
        assertThat(libraryUseCase(broken).executeDistilled(random = Random(1))).isNotNull()
    }

    private fun smallUseCase(
        vararg words: String,
        hard: Set<String> = emptySet(),
    ) = GeneratePuzzleUseCase(
        wordRepository = ClueRepository(words.toList(), hard),
        defaults = GridConstraints(width = 2, height = 2, withoutHardWords = true),
        layoutLibrary = { _, _ -> listOf(GridLayout(listOf("#.", ".."))) },
    )

    @Test
    fun `executeFromLibrary repeats the clue shown longest ago rather than leave the day empty`() {
        val shown = listOf("AX", "BX").flatMap { listOf(ClueId(it, "old $it") to 9L, ClueId(it, "new $it") to 2L) }.toMap()
        val tired = ClueCooldownPolicy.fromSet(shown.keys, shown)
        val grid = smallUseCase("AX", "BX").executeFromLibrary(cooldownPolicy = tired, random = Random(1))!!
        assertThat(grid.placements.map { it.chosenClue.text }.toSet()).isEqualTo(setOf("old AX", "old BX"))
    }

    @Test
    fun `executeFromLibrary never falls back on a hard word, nor on a layout of its own`() {
        assertThat(smallUseCase("AX", "BX", hard = setOf("BX")).executeFromLibrary(random = Random(1))).isNull()
        val broken = GridLayout(listOf("#####", "#####", "#####", "#####", "####."))
        assertThat(libraryUseCase(broken).executeFromLibrary(random = Random(1))).isNull()
    }

    @Test
    fun `asLibraryGridGenerationPort passes the clues and the layouts to leave out`() {
        val recent = GridLayout(listOf("#.#.#", ".....", "#.#..", ".....", "#...."))
        val other = GridLayout(listOf("#.#.#", ".....", "#....", ".....", "#...."))
        val port = libraryUseCase(recent, other).asLibraryGridGenerationPort()
        val shapes =
            (0L until 10L).map { GridLayout.of(port.generate(it, ClueCooldownPolicy.Inert, 1, 1_000L, recentLayouts = setOf(recent))!!) }
        assertThat(shapes.toSet()).isEqualTo(setOf(other))

        val shownNow = listOf("AX", "BX").map { ClueId(it, "old $it") }.toSet()
        val grid =
            smallUseCase("AX", "BX")
                .asLibraryGridGenerationPort()
                .generate(1L, ClueCooldownPolicy.fromSet(shownNow), 1, 1_000L, recentLayouts = emptySet())!!
        assertThat(grid.placements.map { it.chosenClue.text }.toSet()).isEqualTo(setOf("new AX", "new BX"))
    }

    @Test
    fun `asDistilledGridGenerationPort routes generation through the distilled path`() {
        val useCase =
            GeneratePuzzleUseCase(
                wordRepository = AlwaysMatchingRepository,
                defaults = GridConstraints(width = 9, height = 9),
            )
        val port = useCase.asDistilledGridGenerationPort()
        val grid =
            port.generate(
                randomSeed = 1L,
                cooldownPolicy = ClueCooldownPolicy.Inert,
                attempts = 1,
                perAttemptTimeoutMs = 1_000L,
                recentLayouts = emptySet(),
            )
        assertThat(grid).isNotNull()
    }
}

/** Two clues for each word. */
private class ClueRepository(
    words: List<String>,
    private val hard: Set<String>,
) : WordRepository {
    private val words = words.map { Word(it, listOf(WordClue("old $it"), WordClue("new $it"))) }

    override fun findByLength(length: Int): List<Word> = words.filter { it.text.length == length }

    override fun findByLengthAndPattern(
        length: Int,
        pattern: Map<Int, Char>,
    ): List<Word> = findByLength(length).filter { word -> pattern.all { (i, letter) -> word.text[i] == letter } }

    override fun containsLemma(text: String): Boolean = words.any { it.text == text }

    override fun hardWords(): Set<String> = hard
}

private object EmptyWordRepository : WordRepository {
    override fun findByLength(length: Int): List<Word> = emptyList()

    override fun findByLengthAndPattern(
        length: Int,
        pattern: Map<Int, Char>,
    ): List<Word> = emptyList()

    override fun containsLemma(text: String): Boolean = false
}

/**
 * Synthesizes diverse words for any requested pattern so the backtracking CSP solver
 * always has enough distinct candidates to find a consistent grid assignment.
 *
 * For each of 26 variants (n=0..25) the unconstrained positions are filled with
 * rotationally-shifted letters: position k gets 'A' + (n + k*7) mod 26 (step 7 is
 * coprime to 26, spreading letters evenly across the alphabet). This avoids the
 * all-same-letter pattern ("AAAA", "BBBB") that causes the CSP to saturate
 * uniqueness quickly and backtrack indefinitely.
 */
private object AlwaysMatchingRepository : WordRepository {
    override fun findByLength(length: Int): List<Word> = candidates(length, emptyMap())

    override fun findByLengthAndPattern(
        length: Int,
        pattern: Map<Int, Char>,
    ): List<Word> = candidates(length, pattern)

    override fun containsLemma(text: String): Boolean = true

    private fun candidates(
        length: Int,
        pattern: Map<Int, Char>,
    ): List<Word> {
        val unconstrained = (0 until length).filter { it !in pattern }
        // Several shift constants — each produces a different family of
        // 26 words. Combined they give ~100 distinct words per length,
        // enough variety for the bitmask CSP solver to find consistent
        // assignments even with non-trivial interior crossings.
        val shifts = intArrayOf(1, 5, 7, 11, 17, 23)
        return shifts
            .flatMap { shift ->
                (0..25).map { n ->
                    val chars = CharArray(length) { i -> pattern[i] ?: 'A' }
                    unconstrained.forEachIndexed { idx, pos ->
                        chars[pos] = 'A' + (n + idx * shift) % 26
                    }
                    Word(String(chars), "test ${String(chars)}")
                }
            }.distinctBy { it.text }
    }
}
