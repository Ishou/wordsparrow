package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.grid.application.puzzle.CheckCustomWordUseCase
import com.bliss.grid.application.puzzle.CreateCustomPuzzleOutcome
import com.bliss.grid.application.puzzle.CreateCustomPuzzleUseCase
import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import com.bliss.grid.application.puzzle.FilledCellInput
import com.bliss.grid.application.puzzle.GeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.GenerationSlots
import com.bliss.grid.application.puzzle.LoadOrGeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.ValidateWordOutcome
import com.bliss.grid.application.puzzle.ValidateWordUseCase
import com.bliss.grid.domain.generation.GridConstraints
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.domain.model.Word
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.jupiter.api.Test
import java.util.UUID

/** The custom-grid use cases over the real in-memory adapters (ADR-0128). */
class CustomPuzzleUseCasesTest {
    private val puzzles = InMemoryPuzzleRepository()
    private val custom = InMemoryCustomPuzzleRepository(puzzles)
    private val cooldown = InMemoryClueCooldownRepository()
    private val owner = UUID.randomUUID()
    private val check = CheckCustomWordUseCase(custom, ValidateWordUseCase(puzzles))

    private fun creator(
        words: WordRepository = AnyWords,
        slots: GenerationSlots = GenerationSlots(),
    ) = CreateCustomPuzzleUseCase(
        LoadOrGeneratePuzzleUseCase(
            puzzles,
            GeneratePuzzleUseCase(words, GridConstraints(width = 5, height = 5)),
            cooldownRepository = cooldown,
        ),
        custom,
        InMemoryHintWriteCoordinator(),
        UUID::randomUUID,
        slots,
    )

    private suspend fun create(confirmWords: Boolean = true): CreateCustomPuzzleOutcome.Created =
        creator().execute(owner, 5, 5, confirmWords) { true } as CreateCustomPuzzleOutcome.Created

    @Test
    fun `creating stores the grid with its owner and setting`() =
        runTest {
            val created = create(confirmWords = true)

            assertThat(puzzles.get(created.custom.puzzleId)).isEqualTo(created.stored)
            assertThat(custom.find(created.custom.puzzleId)).isEqualTo(created.custom)
            assertThat(created.custom.ownerId).isEqualTo(owner)
        }

    @Test
    fun `a session revoked during generation stores nothing`() =
        runTest {
            val outcome = creator().execute(owner, 5, 5, true) { false }

            assertThat(outcome).isEqualTo(CreateCustomPuzzleOutcome.SessionRevoked)
            assertThat(custom.listByOwner(owner, 10)).isEmpty()
        }

    @Test
    fun `an unfillable size reports a failure and frees the slot`() =
        runTest {
            val useCase = creator(InMemoryWordRepository(emptyList()))

            assertThat(useCase.execute(owner, 5, 5, true) { true }).isEqualTo(CreateCustomPuzzleOutcome.GenerationFailed)
            assertThat(useCase.execute(owner, 5, 5, true) { true }).isEqualTo(CreateCustomPuzzleOutcome.GenerationFailed)
        }

    @Test
    fun `a second simultaneous creation by the same player is refused`() =
        runTest {
            val useCase = creator()
            val release = CompletableDeferred<Unit>()
            val first =
                async {
                    useCase.execute(owner, 5, 5, true) {
                        release.await()
                        true
                    }
                }
            yield()

            assertThat(useCase.execute(owner, 5, 5, true) { true }).isEqualTo(CreateCustomPuzzleOutcome.AlreadyGenerating)
            release.complete(Unit)
            assertThat(first.await()).isInstanceOf(CreateCustomPuzzleOutcome.Created::class)
        }

    @Test
    fun `when the server has no place left, nothing is searched`() =
        runTest {
            val slots = GenerationSlots(atOnce = 1)
            slots.withSlot(UUID.randomUUID(), refused = { null }) {
                assertThat(creator(slots = slots).execute(owner, 5, 5, true) { true }).isEqualTo(CreateCustomPuzzleOutcome.ServerBusy)
            }
        }

    @Test
    fun `the owner's words are confirmed or not`() =
        runTest {
            val created = create()
            val word = firstWordOf(created)
            val wrong = word.mapIndexed { i, c -> if (i == 0) c.copy(letter = if (c.letter == "Z") "Y" else "Z") else c }

            assertThat(check.execute(created.custom.puzzleId, owner, word)).isEqualTo(ValidateWordOutcome.Result(true))
            assertThat(check.execute(created.custom.puzzleId, owner, wrong)).isEqualTo(ValidateWordOutcome.Result(false))
        }

    @Test
    fun `every other case looks like an unknown grid`() =
        runTest {
            val confirmed = create()
            val silent = create(confirmWords = false)
            val daily = UUID.randomUUID()
            puzzles.getOrCompute(daily) { confirmed.stored }
            val word = firstWordOf(confirmed)

            val refused =
                listOf(
                    check.execute(confirmed.custom.puzzleId, UUID.randomUUID(), word),
                    check.execute(silent.custom.puzzleId, owner, firstWordOf(silent)),
                    check.execute(daily, owner, word),
                    check.execute(UUID.randomUUID(), owner, word),
                )

            assertThat(refused.toSet()).isEqualTo(setOf<ValidateWordOutcome>(ValidateWordOutcome.PuzzleNotFound))
        }

    @Test
    fun `erasing a player removes their grids and clue history`() =
        runTest {
            val created = create()
            assertThat(cooldown.snapshot(owner).currentSeq).isEqualTo(1L)

            EraseUserDataUseCase(
                InMemoryHintUsageRepository(),
                InMemoryVerifyUsageRepository(),
                custom,
                InMemoryAuthoredPuzzleRepository(),
                cooldown,
            ).execute(owner)

            assertThat(puzzles.get(created.custom.puzzleId)).isNull()
            assertThat(custom.find(created.custom.puzzleId)).isNull()
            assertThat(cooldown.snapshot(owner).currentSeq).isEqualTo(0L)
        }

    private fun firstWordOf(created: CreateCustomPuzzleOutcome.Created): List<FilledCellInput> {
        val placement =
            created.stored.grid.placements
                .first()
        return placement.letterPositions().map { (at, letter) -> FilledCellInput(at.row.value, at.column.value, letter.toString()) }
    }

    // Accepts any letters, so every size fills instantly.
    private object AnyWords : WordRepository {
        override fun findByLength(length: Int): List<Word> = findByLengthAndPattern(length, emptyMap())

        override fun findByLengthAndPattern(
            length: Int,
            pattern: Map<Int, Char>,
        ): List<Word> =
            listOf(1, 5, 7, 11, 17, 23).flatMap { shift ->
                (0..25).map { n ->
                    val text = String(CharArray(length) { i -> pattern[i] ?: ('A' + (n + i * shift) % 26) })
                    Word(text, "definition $text")
                }
            }

        override fun containsLemma(text: String): Boolean = true
    }
}
