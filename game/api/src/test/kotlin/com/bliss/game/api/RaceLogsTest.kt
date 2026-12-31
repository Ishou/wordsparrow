package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.puzzleId
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UpdateCellUseCase
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.util.UUID

/** The message of an error may quote a letter, so a log carries its type alone (ADR-0133). */
@OptIn(ExperimentalCoroutinesApi::class)
class RaceLogsTest {
    private val logger = LoggerFactory.getLogger("com.bliss.game") as Logger
    private val appender = ListAppender<ILoggingEvent>()

    @BeforeEach
    fun listen() {
        appender.start()
        logger.addAppender(appender)
    }

    @AfterEach
    fun stop() {
        logger.detachAppender(appender)
    }

    private fun failure(): Nothing = throw IllegalStateException("letter P at 0,1")

    private fun assertLogged(event: String) {
        val logged = appender.list.filter { it.message.startsWith(event) }
        assertThat(logged.map { it.formattedMessage }.distinct())
            .containsExactly("$event lobbyId=${lobbyId.value} cause=java.lang.IllegalStateException")
        logged.forEach { assertThat(it.throwableProxy).isNull() }
    }

    @Test
    fun `a race that fails behind the scenes logs no message of an error`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(RaceSamples.waiting())
            repo.mutateRace(lobbyId) { it.start(RaceSamples.puzzle(), it.lobby.players.keys, at.minusSeconds(3)) }
            var broken = false
            val races =
                object : RaceRepository by repo {
                    override suspend fun findRace(id: LobbyId): Race? = if (broken) failure() else repo.findRace(id)
                }
            val puzzles =
                object : PuzzleProvider {
                    override suspend fun fetch(
                        width: Int,
                        height: Int,
                        ownerSessionId: SessionId,
                    ): GamePuzzle = failure()
                }
            val words =
                object : WordValidator {
                    override suspend fun isWordCorrect(
                        puzzleId: UUID,
                        word: Map<Position, Letter>,
                    ): Boolean = true
                }
            val clock =
                object : Clock {
                    override fun now() = at.plusMillis(testScheduler.currentTime)
                }
            val sessions = SessionManager()
            val live = LiveRaces(repo, races, sessions, puzzles, words, clock, backgroundScope)
            for (player in listOf(alice, bob)) {
                val socket = RecordingSocket()
                sessions.register(lobbyId, socket)
                player.userId?.let { sessions.bindUserId(lobbyId, socket, it) }
                sessions.bindSession(lobbyId, socket, player.sessionId.value, proved = true)
            }

            live.arrived(LiveRaces.Racer(lobbyId, bob.sessionId, bob.playerId, proved = true))
            broken = true
            advanceTimeBy(60_000)
            broken = false
            assertLogged("race.recheck_failed")
            assertThat(appender.list.count { it.message.startsWith("race.recheck_failed") }).isEqualTo(1)

            repo.mutateRace(lobbyId) { race ->
                listOf(alice, bob).fold(race) { left, player -> left.giveUp(player.playerId, left.puzzleId(), at)!! }
            }
            live.rooms.changed(lobbyId, RaceEvent.GIVE_UP)
            advanceTimeBy(10_001)
            runCurrent()
            assertLogged("race.next_start_failed")

            sessions.sendEach(lobbyId) { failure() }
            assertLogged("ws.broadcast.frame_failed")
        }

    @Test
    fun `a lobby that cannot be read when the handover ends keeps no other from being checked`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(RaceSamples.waiting(alice))
            val unread = LobbyId("7gQ2xK9q")
            repo.save(RaceSamples.waiting(alice).copy(id = unread, code = LobbyCode("B2C3D4")))
            val lobbies =
                object : LobbyRepository by repo {
                    override suspend fun findById(id: LobbyId) = if (id == unread) failure() else repo.findById(id)
                }
            val clock =
                object : Clock {
                    override fun now() = at.plusMillis(testScheduler.currentTime)
                }
            val puzzles =
                object : PuzzleProvider {
                    override suspend fun fetch(
                        width: Int,
                        height: Int,
                        ownerSessionId: SessionId,
                    ): GamePuzzle = failure()
                }
            val sessions = SessionManager()
            val rooms = LobbyRooms(lobbies, repo, sessions, StartRaceUseCase(repo, puzzles, clock), clock, backgroundScope)
            val seatless =
                listOf(unread, lobbyId).associateWith { id ->
                    RecordingSocket().also {
                        sessions.register(id, it)
                        sessions.bindSession(id, it, bob.sessionId.value)
                    }
                }
            rooms.catchUp(LobbyId("7gQ2xK9r"))
            advanceTimeBy(61_000)

            val logged = appender.list.single { it.message.startsWith("lobby.handover_check_failed") }
            assertThat(logged.formattedMessage)
                .isEqualTo("lobby.handover_check_failed lobbyId=${unread.value} cause=java.lang.IllegalStateException")
            assertThat(logged.throwableProxy).isNull()
            assertThat(seatless.getValue(lobbyId).closed).isNotNull()
            assertThat(seatless.getValue(unread).closed).isNull()
        }

    @Test
    fun `a word that grid cannot judge logs the type of the error alone`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val game = GameSession(RaceSamples.puzzle(), emptyMap(), startedAt = at, completedAt = null)
            repo.save(RaceSamples.waiting().copy(mode = LobbyMode.TOGETHER, state = LobbyLifecycleState.IN_PROGRESS, game = game))
            val words =
                object : WordValidator {
                    override suspend fun isWordCorrect(
                        puzzleId: UUID,
                        word: Map<Position, Letter>,
                    ): Boolean = failure()
                }
            val write = UpdateCellUseCase(repo, SystemClock, words)
            for (cell in game.puzzle.cells.filterIsInstance<LetterCell>()) {
                write(
                    lobbyId,
                    bob.sessionId,
                    bob.playerId,
                    cell.position,
                    Letter('A'),
                )
            }
            write.recheck(lobbyId)

            val logged = appender.list.filter { it.message.startsWith("coop.word_validate_failed") }
            assertThat(logged.map { it.formattedMessage }.distinct())
                .containsExactly(
                    "coop.word_validate_failed lobbyId=${lobbyId.value} puzzleId=${game.puzzle.id} cause=java.lang.IllegalStateException",
                )
            logged.forEach { assertThat(it.throwableProxy).isNull() }
        }
}
