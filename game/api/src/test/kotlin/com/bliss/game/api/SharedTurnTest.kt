package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.containsExactly
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UpdateCellUseCase
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Position
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.util.UUID
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class SharedTurnTest {
    @Test
    fun `a letter written while a snapshot is under way is told after it, and before its word is judged`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val game = GameSession(RaceSamples.puzzle(), emptyMap(), startedAt = at, completedAt = null)
            repo.save(RaceSamples.waiting().copy(mode = LobbyMode.TOGETHER, state = LobbyLifecycleState.IN_PROGRESS, game = game))
            var slow = Duration.ZERO
            val lobbies =
                object : LobbyRepository by repo {
                    override suspend fun findById(id: LobbyId): Lobby? = repo.findById(id).also { delay(slow) }
                }
            val puzzles =
                object : PuzzleProvider {
                    override suspend fun fetch(
                        width: Int,
                        height: Int,
                        ownerSessionId: SessionId,
                    ): GamePuzzle = error("no race here")
                }
            val words =
                object : WordValidator {
                    override suspend fun isWordCorrect(
                        puzzleId: UUID,
                        word: Map<Position, Letter>,
                    ): Boolean = true.also { delay(5.seconds) }
                }
            val clock =
                object : Clock {
                    override fun now() = at
                }
            val sessions = SessionManager()
            val rooms = LobbyRooms(lobbies, repo, sessions, StartRaceUseCase(repo, puzzles, clock), clock, backgroundScope)
            val write = UpdateCellUseCase(repo, clock, words)
            val alices = RecordingSocket()
            sessions.register(lobbyId, alices)

            slow = 1.seconds
            launch { rooms.snapshot(lobbyId) }
            advanceTimeBy(500)
            for ((position, letter) in RaceSamples.word) {
                launch { write(lobbyId, bob.sessionId, bob.playerId, position, letter, turn = rooms.sharedTurn(lobbyId)) }
            }
            launch { rooms.announce(lobbyId, ServerToClientFrame.OwnershipChanged(lobbyId.value, null, null)) }
            advanceTimeBy(2_000)
            assertThat(alices.received().map { it.getValue("type").jsonPrimitive.content })
                .containsExactly("lobbyState", "cellUpdated", "cellUpdated", "ownershipChanged")
            advanceTimeBy(5_000)
            assertThat(alices.received().map { it.getValue("type").jsonPrimitive.content }).containsExactly("wordLocked", "gameSolved")
        }
}
