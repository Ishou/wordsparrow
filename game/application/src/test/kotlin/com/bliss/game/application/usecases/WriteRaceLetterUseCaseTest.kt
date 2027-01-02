package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.Samples.aPos
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.GameClue
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceFinish
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.analytics.AnalyticsEvent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

class WriteRaceLetterUseCaseTest {
    private val clock = FakeClock()
    private val repo = InMemoryLobbyRepository()
    private val puzzle = Samples.cluedPuzzle()
    private val answers = FakeWordValidator(mapOf(pPos to Letter('P'), aPos to Letter('A')))
    private val alice = Player(sessionA, Samples.alice, clock.now(), userA)
    private val bob = Player(sessionB, Samples.bob, clock.now().plusSeconds(1), seat = 1)
    private val counted = mutableListOf<AnalyticsEvent>()
    private val sink =
        object : AnalyticsEventSink {
            override fun record(
                event: AnalyticsEvent,
                sessionId: SessionId?,
            ) {
                counted += event
            }
        }
    private val waiting =
        Lobby(
            id = LobbyId("7gQ2xK9p"),
            ownerSessionId = sessionA,
            players = listOf(alice, bob).associateBy { it.playerId },
            state = LobbyLifecycleState.WAITING,
            gridConfig = GridConfig(5, 5),
            game = null,
            lastActivityAt = clock.now(),
            code = LobbyCode("A2B3C4"),
            ownerUserId = userA,
        )

    private suspend fun racing(
        lobby: Lobby = waiting,
        on: GamePuzzle = puzzle,
    ) {
        repo.save(lobby.copy(mode = LobbyMode.RACE))
        repo.mutateRace(lobby.id) { it.start(on, lobby.players.keys, clock.now()) }
        clock.advance(Duration.ofSeconds(3))
    }

    private suspend fun write(
        player: Player,
        position: Position,
        letter: Char?,
        proved: Boolean = true,
        puzzleId: UUID? = null,
        validator: WordValidator = answers,
    ): UseCaseOutcome<Race> =
        WriteRaceLetterUseCase(repo, clock, validator, sink)
            .invoke(waiting.id, player.sessionId, player.playerId, proved, position, letter?.let(::Letter), puzzleId)

    private val outage = FakeWordValidator(failingPositions = setOf(pPos))

    private suspend fun recheck(
        validator: WordValidator = answers,
        proved: Boolean = true,
    ): UseCaseOutcome<Race> = WriteRaceLetterUseCase(repo, clock, validator, sink).recheck(waiting.id, sessionB, bob.playerId, proved)

    private suspend fun finish(player: Player): List<LobbyEvent> {
        write(player, pPos, 'P')
        clock.advance(Duration.ofSeconds(10))
        return write(player, aPos, 'A').events()
    }

    private fun UseCaseOutcome<*>.events(): List<LobbyEvent> = (this as UseCaseOutcome.Success).result.events

    private fun UseCaseOutcome<*>.error(): UseCaseError = (this as UseCaseOutcome.Failure).error

    private suspend fun race(): Race = repo.findRace(waiting.id)!!

    private suspend fun gridOf(player: Player) = race().grids.getValue(player.playerId)

    @Test
    fun `a letter goes to the grid of its player alone, and is activity of the lobby`() =
        runTest {
            racing()

            val events = write(bob, pPos, 'X').events()

            assertThat(events).containsExactly(LobbyEvent.CellUpdated(sessionB, pPos, Letter('X'), clock.now()))
            assertThat(gridOf(bob).entries.mapValues { it.value.letter }).isEqualTo(mapOf(pPos to Letter('X')))
            assertThat(gridOf(alice).entries).isEmpty()
            assertThat(race().lobby.game!!.entries).isEmpty()
            assertThat(race().lobby.lastActivityAt).isEqualTo(clock.now())

            assertThat(write(bob, pPos, null).events()).containsExactly(LobbyEvent.CellUpdated(sessionB, pPos, null, clock.now()))
            assertThat(gridOf(bob).entries).isEmpty()
        }

    @Test
    fun `a letter without proof of identity is refused`() =
        runTest {
            racing()

            assertThat(write(bob, pPos, 'P', proved = false).error()).isEqualTo(UseCaseError.SessionSecretMismatch)

            assertThat(gridOf(bob).entries).isEmpty()
        }

    @Test
    fun `a letter is dropped before the race begins, on a locked cell, or when meant for another puzzle`() =
        runTest {
            racing()
            clock.advance(Duration.ofMillis(-1))
            assertThat(write(bob, pPos, 'P').events()).isEmpty()
            clock.advance(Duration.ofMillis(1))
            assertThat(write(bob, pPos, 'P', puzzleId = UUID(0, 1)).events()).isEmpty()
            assertThat(gridOf(bob).entries).isEmpty()

            assertThat(write(bob, pPos, 'P', puzzleId = puzzle.id).events()).hasSize(1)
            write(bob, aPos, 'A')
            assertThat(write(bob, aPos, 'B').events()).isEmpty()
            assertThat(gridOf(bob).entries[aPos]?.letter).isEqualTo(Letter('A'))
        }

    @Test
    fun `without a grid there is nothing to write in`() =
        runTest {
            assertThat(write(bob, pPos, 'P').error()).isEqualTo(UseCaseError.InvalidState)
            repo.save(waiting.copy(mode = LobbyMode.RACE))
            assertThat(write(bob, pPos, 'P').error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(write(bob, pPos, 'P', puzzleId = puzzle.id).events()).isEmpty()

            racing()
            val carol = Player(sessionC, Samples.bob, clock.now(), seat = 2)
            assertThat(write(carol, pPos, 'P').error()).isEqualTo(UseCaseError.PlayerNotInLobby)
            repo.mutate(waiting.id) { it.copy(players = it.players + (carol.playerId to carol)) }
            assertThat(write(carol, pPos, 'P').error()).isEqualTo(UseCaseError.InvalidState)
        }

    @Test
    fun `a wrong word is rejected, and a check that fails keeps the letter`() =
        runTest {
            racing()
            write(bob, pPos, 'X')

            val events = write(bob, aPos, 'A').events()
            assertThat(events.last()).isEqualTo(LobbyEvent.WordRejected(setOf(pPos, aPos), clock.now()))

            assertThat(write(bob, pPos, 'P', validator = outage).events().drop(1))
                .containsExactly(LobbyEvent.WordsUnchecked)
            assertThat(gridOf(bob).entries[pPos]?.letter).isEqualTo(Letter('P'))
            assertThat(gridOf(bob).locked).isEmpty()
        }

    @Test
    fun `the first to finish wins, and the others go on and get the next ranks`() =
        runTest {
            racing()
            val startedAt = clock.now()

            val won = finish(bob)

            val wonAt = startedAt.plusSeconds(10)
            val letters = mapOf(pPos to CellEntry(sessionB, Letter('P'), startedAt), aPos to CellEntry(sessionB, Letter('A'), wonAt))
            assertThat(won).containsExactly(
                LobbyEvent.CellUpdated(sessionB, aPos, Letter('A'), wonAt),
                LobbyEvent.WordLocked(setOf(pPos, aPos), bob.playerId, wonAt),
                LobbyEvent.GameSolved(10_000, letters),
            )
            assertThat(race().lobby.state).isEqualTo(LobbyLifecycleState.COMPLETED)
            assertThat(gridOf(bob).finish).isEqualTo(RaceFinish(1, wonAt))
            assertThat(gridOf(alice).finish).isNull()

            assertThat((finish(alice).last() as LobbyEvent.GameSolved).durationMs).isEqualTo(20_000)
            assertThat(gridOf(alice).finish).isEqualTo(RaceFinish(2, wonAt.plusSeconds(10)))
            assertThat(race().lobby.game?.completedAt).isEqualTo(wonAt)
            assertThat(counted).containsExactly(AnalyticsEvent.GameSolved("5x5", 2, 10_000))
        }

    @Test
    fun `ranks and times follow the order in which the checks come back`() =
        runTest {
            racing()
            write(alice, pPos, 'P')
            write(bob, pPos, 'P')

            val events = write(alice, aPos, 'A', validator = duringCheck { write(bob, aPos, 'A') }).events()

            val bobFinish = gridOf(bob).finish!!
            assertThat(bobFinish.rank).isEqualTo(1)
            assertThat(gridOf(alice).finish).isEqualTo(RaceFinish(2, bobFinish.at.plusSeconds(1)))
            assertThat(events[1]).isEqualTo(LobbyEvent.WordLocked(setOf(pPos, aPos), alice.playerId, clock.now()))
        }

    @Test
    fun `a letter changed, or a player gone, while the word is checked is not locked`() =
        runTest {
            racing()
            write(bob, pPos, 'P')
            val changed = write(bob, aPos, 'A', validator = duringCheck { write(bob, aPos, 'Z') }).events()
            assertThat(changed.filterIsInstance<LobbyEvent.WordLocked>().single().positions).isEqualTo(setOf(pPos))
            assertThat(gridOf(bob).finish).isNull()

            write(alice, pPos, 'P')
            val leaves = duringCheck { repo.mutate(waiting.id) { it.copy(players = it.players - alice.playerId) } }
            assertThat(write(alice, aPos, 'A', validator = leaves).events()).hasSize(1)
            assertThat(race().grids[alice.playerId]).isNull()
        }

    @Test
    fun `a check that outlives its race locks nothing in the next one`() =
        runTest {
            racing()
            write(bob, pPos, 'P')
            val nextRace =
                duringCheck {
                    val next = puzzle.copy(id = UUID(0, 1))
                    repo.mutateRace(waiting.id) { it.start(next, it.lobby.players.keys, clock.now(), ended = puzzle.id) }
                    clock.advance(Duration.ofSeconds(3))
                    write(bob, pPos, 'P', validator = outage)
                    write(bob, aPos, 'A', validator = outage)
                }

            val events = write(bob, aPos, 'A', validator = nextRace).events()

            assertThat(events).containsExactly(LobbyEvent.CellUpdated(sessionB, aPos, Letter('A'), clock.now().minusSeconds(4)))
            assertThat(gridOf(bob).entries.mapValues { it.value.letter }).isEqualTo(mapOf(pPos to Letter('P'), aPos to Letter('A')))
            assertThat(gridOf(bob).locked).isEmpty()
        }

    @Test
    fun `a word that crosses a locked one says only what is new`() =
        runTest {
            val sPos = Position(1, 4)
            val down = GameClue(UUID(0, 2), GameClueDirection.DOWN, aPos, 2, "AS")
            racing(on = puzzle.copy(cells = puzzle.cells + LetterCell(sPos, Letter('S')), clues = puzzle.clues + down))
            val both = FakeWordValidator(mapOf(pPos to Letter('P'), aPos to Letter('A'), sPos to Letter('S')))
            write(bob, pPos, 'P', validator = both)
            write(bob, aPos, 'A', validator = both)

            assertThat(write(bob, sPos, 'X', validator = both).events()[1]).isEqualTo(LobbyEvent.WordRejected(setOf(sPos), clock.now()))
            assertThat(write(bob, sPos, 'S', validator = both).events()[1])
                .isEqualTo(LobbyEvent.WordLocked(setOf(sPos), bob.playerId, clock.now()))
        }

    @Test
    fun `checking again locks the full words left behind, finishes the grid, and says nothing of the wrong ones`() =
        runTest {
            racing()
            write(bob, pPos, 'X')
            write(bob, aPos, 'A')
            assertThat(recheck().events()).isEmpty()

            write(bob, pPos, 'P', validator = outage)
            assertThat(recheck(outage).events()).containsExactly(LobbyEvent.WordsUnchecked)
            assertThat(gridOf(bob).locked).isEmpty()

            val events = recheck().events()
            assertThat(events[0]).isEqualTo(LobbyEvent.WordLocked(setOf(pPos, aPos), bob.playerId, clock.now()))
            assertThat(events[1]).isInstanceOf<LobbyEvent.GameSolved>()
            assertThat(gridOf(bob).finish?.rank).isEqualTo(1)
            assertThat(recheck().events()).containsExactly(LobbyEvent.AlreadySettled)
        }

    @Test
    fun `checking again needs proof, and asks nothing for a grid given up`() =
        runTest {
            racing()
            write(bob, pPos, 'P', validator = outage)
            write(bob, aPos, 'A', validator = outage)
            assertThat(recheck(proved = false).error()).isEqualTo(UseCaseError.SessionSecretMismatch)

            repo.mutateRace(waiting.id) { it.giveUp(bob.playerId, puzzle.id, clock.now()) }
            assertThat(recheck(outage).events()).isEmpty()
        }

    @Test
    fun `what a letter does is told in its turn, after the check`() =
        runTest {
            racing()
            write(bob, pPos, 'P')
            val order = mutableListOf<String>()
            val turn =
                RaceTurn { step ->
                    order += "turn"
                    step().also { order += "locked ${gridOf(bob).locked.size}" }
                }

            WriteRaceLetterUseCase(repo, clock, duringCheck { order += "check" })
                .invoke(waiting.id, sessionB, bob.playerId, true, aPos, Letter('A'), null, turn)

            assertThat(order).containsExactly("check", "turn", "locked 2")
        }

    @Test
    fun `a won race is kept for as long as somebody writes in it`() =
        runTest {
            val guest = alice.copy(userId = null)
            racing(waiting.copy(ownerUserId = null, players = listOf(guest, bob).associateBy { it.playerId }))
            finish(bob)
            val collector = LobbyGarbageCollector(repo, PurgeRecorder(), clock, {})

            clock.advance(Duration.ofDays(6))
            write(guest, pPos, 'X')
            clock.advance(Duration.ofDays(6))
            collector.sweepOnce()
            assertThat(repo.findById(waiting.id)).isNotNull()

            clock.advance(Duration.ofDays(2))
            collector.sweepOnce()
            assertThat(repo.findById(waiting.id)).isNull()
        }

    /** Runs [action] while the word is being checked, which takes a second. */
    private fun duringCheck(action: suspend () -> Unit) =
        object : WordValidator {
            override suspend fun isWordCorrect(
                puzzleId: UUID,
                word: Map<Position, Letter>,
            ): Boolean {
                action()
                clock.advance(Duration.ofSeconds(1))
                return answers.isWordCorrect(puzzleId, word)
            }
        }
}
