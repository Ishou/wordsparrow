package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleOutcome
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleUseCase
import com.bliss.grid.application.puzzle.GenerationSlots
import com.bliss.grid.application.puzzle.HintWriteCoordinator
import com.bliss.grid.domain.authoring.AuthorEntries
import com.bliss.grid.domain.authoring.AuthorEntriesError
import com.bliss.grid.domain.authoring.AuthorEntryInput
import com.bliss.grid.domain.authoring.AuthorEntryProblem
import com.bliss.grid.domain.authoring.AuthorGridResult
import com.bliss.grid.domain.model.Grid
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Creation over the real in-memory adapters; only the search for a grid is replaced (ADR-0132). */
class CreateAuthoredPuzzleUseCaseTest {
    private val owner = UUID.randomUUID()
    private val authored = InMemoryAuthoredPuzzleRepository()
    private val slots = GenerationSlots()
    private val inputs =
        listOf("Été" to "Saison", "Noël" to "Fête", "Belle-mère" to "Reine").map { (word, clue) ->
            AuthorEntryInput(word, clue)
        }

    private val locks =
        object : HintWriteCoordinator {
            var held = false
            private val real = InMemoryHintWriteCoordinator()

            override suspend fun <T> withUserLock(
                userId: UUID,
                block: suspend (Connection) -> T,
            ): T =
                real.withUserLock(userId) {
                    held = true
                    try {
                        block(it)
                    } finally {
                        held = false
                    }
                }
        }

    private fun useCase(
        now: Instant = NOW,
        slots: GenerationSlots = this.slots,
        generate: (AuthorEntries) -> AuthorGridResult = { AuthorGridResult.Built(Grid.fromPlacements(10, 10, emptyList())) },
    ) = CreateAuthoredPuzzleUseCase(generate, authored, locks, slots, Clock.fixed(now, ZoneOffset.UTC), UUID::randomUUID)

    private suspend fun CreateAuthoredPuzzleUseCase.create() = execute(owner, "Camille", inputs) { true }

    @Test
    fun `stores the grid with its author's name and entries as typed`() =
        runTest {
            val created = useCase().create() as CreateAuthoredPuzzleOutcome.Created

            assertThat(authored.find(created.puzzle.puzzleId)).isEqualTo(AuthoredPuzzleState.Live(created.puzzle))
            assertThat(created.puzzle.authorName).isEqualTo("Camille")
            assertThat(created.puzzle.entries.last()).isEqualTo(AuthoredEntry("Belle-mère", "Reine"))
        }

    @Test
    fun `no database connection is held while the grid is searched`() =
        runTest {
            var heldDuringSearch = true
            useCase {
                heldDuringSearch = locks.held
                AuthorGridResult.Built(Grid.fromPlacements(10, 10, emptyList()))
            }.create()

            assertThat(heldDuringSearch).isEqualTo(false)
        }

    @Test
    fun `names the entries that do not fit by their place in the list, and stores nothing`() =
        runTest {
            val outcome = useCase { AuthorGridResult.DoesNotFit(listOf(it.entries[2], it.entries[0])) }.create()

            assertThat(outcome).isEqualTo(CreateAuthoredPuzzleOutcome.DoesNotFit(listOf(0, 2)))
            assertThat(authored.listByOwner(owner, 10)).isEmpty()
        }

    @Test
    fun `refuses invalid entries without searching`() =
        runTest {
            val creator = useCase { error("must not search") }

            assertThat(creator.execute(owner, "Camille", emptyList()) { true })
                .isEqualTo(CreateAuthoredPuzzleOutcome.Invalid(listOf(AuthorEntriesError.TooFew(0))))
            assertThat(creator.execute(owner, "Camille", List(5_000) { inputs[0] }) { true })
                .isEqualTo(CreateAuthoredPuzzleOutcome.Invalid(listOf(AuthorEntriesError.TooMany(5_000))))
        }

    @Test
    fun `the raw text is bounded before it is tidied`() =
        runTest {
            val padded = AuthorEntryInput("Or" + " ".repeat(119), "Métal" + " ".repeat(116))

            assertThat(useCase { error("must not search") }.execute(owner, "Camille", inputs + padded) { true }).isEqualTo(
                CreateAuthoredPuzzleOutcome.Invalid(
                    listOf(
                        AuthorEntriesError.InvalidEntry(3, AuthorEntryProblem.WORD_TOO_LONG),
                        AuthorEntriesError.InvalidEntry(3, AuthorEntryProblem.CLUE_TOO_LONG),
                    ),
                ),
            )
        }

    @Test
    fun `decomposed accents do not make an entry too long`() =
        runTest {
            val decomposed = AuthorEntryInput("e\u0301".repeat(15), "e\u0301".repeat(30))

            assertThat(
                useCase().execute(owner, "Camille", inputs + decomposed) { true },
            ).isInstanceOf<CreateAuthoredPuzzleOutcome.Created>()
        }

    @Test
    fun `an account builds one grid at a time, whatever its kind`() =
        runTest {
            slots.withSlot(owner, refused = { error("the slot is free") }) {
                assertThat(useCase().create()).isEqualTo(CreateAuthoredPuzzleOutcome.AlreadyGenerating)
            }
            assertThat(useCase().create()).isInstanceOf<CreateAuthoredPuzzleOutcome.Created>()
        }

    @Test
    fun `when the server has no place left, nothing is searched nor stored`() =
        runTest {
            slots.withSlot(UUID.randomUUID(), refused = { error("a place is free") }) {
                slots.withSlot(UUID.randomUUID(), refused = { error("a place is free") }) {
                    assertThat(useCase { error("must not search") }.create()).isEqualTo(CreateAuthoredPuzzleOutcome.ServerBusy)
                }
            }
            assertThat(authored.listByOwner(owner, 10)).isEmpty()
        }

    @Test
    fun `the twenty-first grid of a day is refused, erased ones included, until the first is a day old`() =
        runTest {
            repeat(CreateAuthoredPuzzleUseCase.DAILY_QUOTA) {
                val created = useCase().create() as CreateAuthoredPuzzleOutcome.Created
                authored.erase(created.puzzle.puzzleId, NOW, owner)
            }

            assertThat(useCase { error("must not search") }.create()).isEqualTo(CreateAuthoredPuzzleOutcome.QuotaReached)
            assertThat(useCase(now = NOW.plusSeconds(86_401)).create()).isInstanceOf<CreateAuthoredPuzzleOutcome.Created>()
        }

    @Test
    fun `a grid stored by another server during the search counts towards the limit`() =
        runTest {
            repeat(CreateAuthoredPuzzleUseCase.DAILY_QUOTA - 1) { useCase().create() }

            val outcome =
                useCase {
                    runBlocking { useCase(slots = GenerationSlots()).create() }
                    AuthorGridResult.Built(Grid.fromPlacements(10, 10, emptyList()))
                }.create()

            assertThat(outcome).isEqualTo(CreateAuthoredPuzzleOutcome.QuotaReached)
        }

    @Test
    fun `nothing is stored once the session is no longer valid`() =
        runTest {
            assertThat(useCase().execute(owner, "Camille", inputs) { false }).isEqualTo(CreateAuthoredPuzzleOutcome.SessionRevoked)
            assertThat(authored.listByOwner(owner, 10)).isEmpty()
        }

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-29T15:30:00Z")
    }
}
