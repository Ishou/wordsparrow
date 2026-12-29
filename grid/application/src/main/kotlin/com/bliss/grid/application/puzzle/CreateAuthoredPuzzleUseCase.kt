package com.bliss.grid.application.puzzle

import com.bliss.grid.domain.authoring.AuthorEntries
import com.bliss.grid.domain.authoring.AuthorEntriesError
import com.bliss.grid.domain.authoring.AuthorEntriesResult
import com.bliss.grid.domain.authoring.AuthorEntryInput
import com.bliss.grid.domain.authoring.AuthorEntryProblem
import com.bliss.grid.domain.authoring.AuthorGridResult
import org.slf4j.LoggerFactory
import java.sql.Connection
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** Builds a grid around an author's words and stores it (ADR-0132). The caller has already checked the capability. */
class CreateAuthoredPuzzleUseCase(
    /** Blocks for up to about 20 seconds, so it never runs while a database connection is held. */
    private val generate: (AuthorEntries) -> AuthorGridResult,
    private val authoredPuzzles: AuthoredPuzzleRepository,
    private val writeCoordinator: HintWriteCoordinator,
    private val slots: GenerationSlots,
    private val clock: Clock = Clock.systemUTC(),
    private val newId: () -> UUID,
) {
    private val log = LoggerFactory.getLogger(CreateAuthoredPuzzleUseCase::class.java)

    /** [sessionStillValid] runs under the user lock: an erasure that starts later waits for the grid, and finds it. */
    suspend fun execute(
        ownerId: UUID,
        authorName: String,
        inputs: List<AuthorEntryInput>,
        sessionStillValid: suspend () -> Boolean,
    ): CreateAuthoredPuzzleOutcome {
        // Far past the limit, listing what is wrong with each entry helps nobody and costs more with each one.
        if (inputs.size > MAX_CHECKED_ENTRIES) return invalid(listOf(AuthorEntriesError.TooMany(inputs.size)))
        val oversized = inputs.flatMapIndexed(::oversized)
        if (oversized.isNotEmpty()) return invalid(oversized)
        val entries =
            when (val parsed = AuthorEntries.of(inputs)) {
                is AuthorEntriesResult.Invalid -> return invalid(parsed.errors)
                is AuthorEntriesResult.Valid -> parsed.entries
            }
        return slots.withSlot(ownerId, refused = ::refusal) { build(ownerId, authorName, entries, sessionStillValid) }
    }

    private fun refusal(reason: GenerationSlots.Refusal): CreateAuthoredPuzzleOutcome =
        when (reason) {
            GenerationSlots.Refusal.ACCOUNT_BUSY -> CreateAuthoredPuzzleOutcome.AlreadyGenerating
            GenerationSlots.Refusal.SERVER_BUSY -> CreateAuthoredPuzzleOutcome.ServerBusy
        }

    private suspend fun build(
        ownerId: UUID,
        authorName: String,
        entries: AuthorEntries,
        sessionStillValid: suspend () -> Boolean,
    ): CreateAuthoredPuzzleOutcome {
        if (writeCoordinator.withUserLock(ownerId) { quotaReached(it, ownerId) }) return CreateAuthoredPuzzleOutcome.QuotaReached
        val started = clock.millis()
        val grid =
            when (val result = generate(entries)) {
                is AuthorGridResult.Built -> result.grid
                is AuthorGridResult.DoesNotFit -> {
                    log.info(
                        "event=authored_puzzle_does_not_fit entries={} left_out={} elapsed_ms={}",
                        entries.entries.size,
                        result.leftOut.size,
                        clock.millis() - started,
                    )
                    return CreateAuthoredPuzzleOutcome.DoesNotFit(result.leftOut.map(entries.entries::indexOf).sorted())
                }
            }
        val asTyped = entries.entries.map { AuthoredEntry(it.word, it.clue) }
        val puzzle = AuthoredPuzzle(newId(), ownerId, authorName, asTyped, grid, clock.instant())
        return writeCoordinator.withUserLock(ownerId) { conn ->
            when {
                !sessionStillValid() -> CreateAuthoredPuzzleOutcome.SessionRevoked
                // Asked again: another server may have stored one meanwhile.
                quotaReached(conn, ownerId) -> CreateAuthoredPuzzleOutcome.QuotaReached
                else -> {
                    authoredPuzzles.create(conn, puzzle)
                    log.info(
                        "event=authored_puzzle_created puzzle_id={} entries={} width={} height={} elapsed_ms={}",
                        puzzle.puzzleId,
                        asTyped.size,
                        grid.width,
                        grid.height,
                        clock.millis() - started,
                    )
                    CreateAuthoredPuzzleOutcome.Created(puzzle)
                }
            }
        }
    }

    private fun quotaReached(
        conn: Connection,
        ownerId: UUID,
    ): Boolean = authoredPuzzles.countCreatedSince(conn, ownerId, clock.instant().minus(QUOTA_WINDOW)) >= DAILY_QUOTA

    // Well past what the domain accepts: decomposed accents take more characters than the text it judges.
    private fun oversized(
        index: Int,
        input: AuthorEntryInput,
    ): List<AuthorEntriesError> =
        listOfNotNull(
            AuthorEntryProblem.WORD_TOO_LONG.takeIf { input.word.codePointCount(0, input.word.length) > MAX_RAW_WORD },
            AuthorEntryProblem.CLUE_TOO_LONG.takeIf { input.clue.codePointCount(0, input.clue.length) > MAX_RAW_CLUE },
        ).map { AuthorEntriesError.InvalidEntry(index, it) }

    private fun invalid(errors: List<AuthorEntriesError>) = CreateAuthoredPuzzleOutcome.Invalid(errors)

    companion object {
        const val DAILY_QUOTA: Int = 20
        private val QUOTA_WINDOW: Duration = Duration.ofDays(1)
        private const val MAX_CHECKED_ENTRIES: Int = 100
        private const val MAX_RAW_WORD: Int = 120
        private const val MAX_RAW_CLUE: Int = 120
    }
}

sealed interface CreateAuthoredPuzzleOutcome {
    data class Created(
        val puzzle: AuthoredPuzzle,
    ) : CreateAuthoredPuzzleOutcome

    data class Invalid(
        val errors: List<AuthorEntriesError>,
    ) : CreateAuthoredPuzzleOutcome

    /** Indexes in the submitted list, never empty. */
    data class DoesNotFit(
        val leftOut: List<Int>,
    ) : CreateAuthoredPuzzleOutcome

    data object AlreadyGenerating : CreateAuthoredPuzzleOutcome

    data object ServerBusy : CreateAuthoredPuzzleOutcome

    data object QuotaReached : CreateAuthoredPuzzleOutcome

    data object SessionRevoked : CreateAuthoredPuzzleOutcome
}
