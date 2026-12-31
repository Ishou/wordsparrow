package com.bliss.game.api

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Position
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import java.time.Instant
import java.util.UUID

/** Races on [repo] for a route under test, each on a new grid of [RaceSamples], where every full word is right. */
internal fun testRaces(
    repo: InMemoryLobbyRepository,
    sessions: SessionManager = SessionManager(),
    scope: CoroutineScope = CoroutineScope(Dispatchers.Default),
    clock: Clock = SystemClock,
    openedLongAgo: Boolean = false,
    puzzle: () -> GamePuzzle = { RaceSamples.puzzle(UUID.randomUUID()) },
): LiveRaces {
    val shifted = ShiftedClock(clock)
    val races =
        LiveRaces(
            repo,
            repo,
            sessions,
            object : PuzzleProvider {
                override suspend fun fetch(
                    width: Int,
                    height: Int,
                    ownerSessionId: SessionId,
                ): GamePuzzle = puzzle()
            },
            object : WordValidator {
                override suspend fun isWordCorrect(
                    puzzleId: UUID,
                    word: Map<Position, Letter>,
                ): Boolean = true
            },
            shifted,
            scope,
        )
    if (openedLongAgo) {
        shifted.by = -3_600
        races.rooms.absentees(RaceSamples.waiting())
        shifted.by = 0
    }
    return races
}

private class ShiftedClock(
    private val clock: Clock,
) : Clock {
    @Volatile
    var by = 0L

    override fun now(): Instant = clock.now().plusSeconds(by)
}
