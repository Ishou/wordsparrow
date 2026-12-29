package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

class StartRaceUseCaseTest {
    private val h = Harness()
    private val a = PlayerId.of(userA, sessionA)
    private val b = PlayerId.of(null, sessionB)
    private var racers = setOf(a, b)
    private var duringFetch: suspend () -> Unit = {}
    private var fetched = 0
    private val puzzles =
        object : PuzzleProvider {
            override suspend fun fetch(
                width: Int,
                height: Int,
                ownerSessionId: SessionId,
            ): GamePuzzle {
                fetched += 1
                duringFetch.also { duringFetch = {} }()
                return Samples.puzzle().copy(id = UUID.randomUUID())
            }
        }
    private val startRace = StartRaceUseCase(h.repo, puzzles, h.clock)

    private suspend fun waiting(): LobbyId {
        val id = h.create(sessionA, alice, userA).value.id
        h.join(id, sessionB, bob)
        SetModeUseCase(h.repo, h.clock)(id, sessionA, LobbyMode.RACE, userA)
        return id
    }

    private suspend fun start(
        id: LobbyId,
        ended: UUID? = null,
        by: SessionId = sessionA,
    ): UseCaseOutcome<Race> = startRace.byHost(id, by, userA.takeIf { by == sessionA }, ended) { racers }

    private suspend fun countdownEnds(
        id: LobbyId,
        ended: UUID,
    ): UseCaseOutcome<Race> = startRace.byCountdown(id, ended) { racers }

    private suspend fun win(id: LobbyId) =
        h.repo.mutateRace(id) { race ->
            val (puzzle, _, at) = race.lobby.game!!
            val word = puzzle.cells.filterIsInstance<LetterCell>().associate { it.position to it.answer!! }
            word.entries.fold(race) { r, (position, letter) -> r.write(b, puzzle.id, position, letter, at)!! }.lock(b, puzzle.id, word, at)
        }

    private suspend fun giveUp(
        id: LobbyId,
        players: Set<PlayerId>,
    ) = players.forEach { player ->
        h.repo.mutateRace(id) {
            it.giveUp(
                player,
                it.lobby.game!!
                    .puzzle.id,
                h.clock.now(),
            )
        }
    }

    private suspend fun race(id: LobbyId): Race = h.repo.findRace(id)!!

    private suspend fun puzzleOf(id: LobbyId): UUID =
        race(id)
            .lobby.game!!
            .puzzle.id

    private fun UseCaseOutcome<*>.events(): List<LobbyEvent> = (this as UseCaseOutcome.Success).result.events

    private fun UseCaseOutcome<*>.error(): UseCaseError = (this as UseCaseOutcome.Failure).error

    @Test
    fun `the host starts a race for the players present who have proved who they are`() =
        runTest {
            val id = waiting()
            h.join(id, sessionC, bob)
            // The time counts from when the puzzle is there, not from when it is asked for.
            duringFetch = { h.clock.advance(Duration.ofSeconds(5)) }

            val started = start(id)

            val race = race(id)
            assertThat(started.events()).containsExactly(LobbyEvent.GameStarted(race.lobby.game!!))
            assertThat(race.grids.keys).isEqualTo(setOf(a, b))
            assertThat(race.lobby.state).isEqualTo(LobbyLifecycleState.IN_PROGRESS)
            assertThat(race.lobby.game!!.startedAt).isEqualTo(h.clock.now().plusSeconds(3))
        }

    @Test
    fun `a start without the host or without two racers asks for no puzzle`() =
        runTest {
            assertThat(start(LobbyId.generate()).error()).isEqualTo(UseCaseError.InvalidState)
            val id = waiting()
            assertThat(start(id, by = sessionB).error()).isEqualTo(UseCaseError.NotOwner)
            racers = setOf(a)
            assertThat(start(id).error()).isEqualTo(UseCaseError.InvalidState)
            racers = setOf(a, PlayerId.of(null, sessionC))
            assertThat(start(id).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(fetched).isEqualTo(0)
        }

    @Test
    fun `everything is checked again once the puzzle is there`() =
        runTest {
            val id = waiting()
            duringFetch = { racers = setOf(a) }
            assertThat(start(id).error()).isEqualTo(UseCaseError.InvalidState)

            racers = setOf(a, b)
            duringFetch = { h.relinquish(id, sessionA, userA) }
            assertThat(start(id).error()).isEqualTo(UseCaseError.NotOwner)
            assertThat(race(id).grids.keys).isEmpty()
        }

    @Test
    fun `two starts at once give one race`() =
        runTest {
            val id = waiting()
            duringFetch = { start(id) }
            assertThat(start(id).error()).isEqualTo(UseCaseError.InvalidState)

            val first = puzzleOf(id)
            duringFetch = { start(id, ended = first) }
            assertThat(start(id, ended = first).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(race(id).grids.keys).isEqualTo(setOf(a, b))
        }

    @Test
    fun `before the win, the host ends the race by naming it, and starts again or goes back`() =
        runTest {
            val id = waiting()
            start(id)
            val before = race(id)
            assertThat(start(id).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(start(id, ended = UUID(0, 1)).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(h.returnToSalon(id, sessionA, userA).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(h.returnToSalon(id, sessionA, userA, UUID(0, 1)).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(race(id)).isEqualTo(before)

            assertThat(start(id, ended = puzzleOf(id)).events()).hasSize(1)
            assertThat(h.returnToSalon(id, sessionB, null, puzzleOf(id)).error()).isEqualTo(UseCaseError.NotOwner)
            assertThat(h.returnToSalon(id, sessionA, userA, puzzleOf(id)).events()).containsExactly(LobbyEvent.ReturnedToSalon)
            assertThat(race(id).grids.keys).isEmpty()
            assertThat(h.returnToSalon(id, sessionA, userA).error()).isEqualTo(UseCaseError.InvalidState)
        }

    @Test
    fun `going back checks under the lock which race it ends`() =
        runTest {
            val id = waiting()
            start(id)
            val first = puzzleOf(id)
            val racing =
                object : LobbyRepository by h.repo {
                    override suspend fun findById(id: LobbyId): Lobby? = h.repo.findById(id).also { start(id, ended = first) }
                }

            assertThat(ReturnToSalonUseCase(racing, h.clock)(id, sessionA, userA, first).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(race(id).grids.keys).isEqualTo(setOf(a, b))
        }

    @Test
    fun `once somebody has won, the race may go unnamed`() =
        runTest {
            val id = waiting()
            start(id)
            win(id)
            assertThat(start(id, ended = UUID(0, 1)).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(start(id).events()).hasSize(1)

            win(id)
            assertThat(h.returnToSalon(id, sessionA, userA).events()).hasSize(1)
            assertThat(race(id).lobby.mode).isEqualTo(LobbyMode.RACE)
        }

    @Test
    fun `the end of the countdown starts the next race, won or not, unless somebody plays again`() =
        runTest {
            val id = waiting()
            start(id)
            val first = puzzleOf(id)
            giveUp(id, setOf(a))
            assertThat(countdownEnds(id, first).error()).isEqualTo(UseCaseError.InvalidState)

            giveUp(id, setOf(b))
            assertThat(countdownEnds(id, first).events()).hasSize(1)
            giveUp(id, setOf(a, b))
            assertThat(countdownEnds(id, first).error()).isEqualTo(UseCaseError.InvalidState)

            h.join(id, sessionC, bob)
            h.relinquish(id, sessionA, userA)
            racers = setOf(b, PlayerId.of(null, sessionC))
            assertThat(countdownEnds(id, puzzleOf(id)).error()).isEqualTo(UseCaseError.InvalidState)
        }

    @Test
    fun `a shared start that waits for its puzzle does not start a lobby that became a race`() =
        runTest {
            val id = waiting()
            val setMode = SetModeUseCase(h.repo, h.clock)
            setMode(id, sessionA, LobbyMode.TOGETHER, userA)
            duringFetch = { setMode(id, sessionA, LobbyMode.RACE, userA) }

            assertThat(StartGameUseCase(h.repo, puzzles, h.clock)(id, sessionA, userA).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(race(id).lobby.state).isEqualTo(LobbyLifecycleState.WAITING)
        }

    @Test
    fun `a shared start or replay never touches a race`() =
        runTest {
            val id = waiting()
            assertThat(h.start(id, sessionA, userA).error()).isEqualTo(UseCaseError.InvalidState)
            start(id)
            win(id)
            assertThat(h.rematch(id, sessionA, null, userA).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(race(id).grids.keys).isEqualTo(setOf(a, b))
        }
}
