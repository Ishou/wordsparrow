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
import java.util.UUID

/** Races on [repo] for a route under test, each on a new grid of [RaceSamples], where every full word is right. */
internal fun testRaces(
    repo: InMemoryLobbyRepository,
    sessions: SessionManager = SessionManager(),
    scope: CoroutineScope = CoroutineScope(Dispatchers.Default),
    clock: Clock = SystemClock,
    puzzle: () -> GamePuzzle = { RaceSamples.puzzle(UUID.randomUUID()) },
) = LiveRaces(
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
    clock,
    scope,
)
