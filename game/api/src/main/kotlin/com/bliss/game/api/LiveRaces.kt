package com.bliss.game.api

import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.EnterRaceUseCase
import com.bliss.game.application.usecases.GiveUpRaceUseCase
import com.bliss.game.application.usecases.SetModeUseCase
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.application.usecases.WriteRaceLetterUseCase
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.slf4j.LoggerFactory
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** What the players of a race do over their connections (ADR-0133). Whoever must hear of it has been told when a call returns. */
class LiveRaces(
    lobbies: LobbyRepository,
    races: RaceRepository,
    private val sessions: SessionManager,
    puzzles: PuzzleProvider,
    words: WordValidator,
    clock: Clock,
    private val scope: CoroutineScope,
    analytics: AnalyticsEventSink = AnalyticsEventSink.Noop,
    private val recheckPause: Duration = RECHECK_PAUSE,
) {
    /** One player on one of their connections; [proved] says whether that connection has proved it (ADR-0133 §7). */
    data class Racer(
        val lobbyId: LobbyId,
        val sessionId: SessionId,
        val playerId: PlayerId,
        val proved: Boolean,
    )

    private val log = LoggerFactory.getLogger(LiveRaces::class.java)
    private val startRace = StartRaceUseCase(races, puzzles, clock, analytics)
    private val enterRace = EnterRaceUseCase(races)
    private val writeLetter = WriteRaceLetterUseCase(races, clock, words, analytics)
    private val giveUpRace = GiveUpRaceUseCase(races, clock)

    val setMode = SetModeUseCase(lobbies, clock)
    val rooms = LobbyRooms(lobbies, races, sessions, startRace, clock, scope)

    /** Checks still to do at a short pause for a player whose words were not all judged. */
    private val checksLeft = ConcurrentHashMap<Pair<LobbyId, PlayerId>, Int>()

    /** To call once the connection of [racer] counts among the racers, and before its snapshot, which then shows their grid. */
    suspend fun enter(racer: Racer) {
        enterRace(racer.lobbyId, racer.playerId, racer.proved)
    }

    /** [racer] has their snapshot: the others see them, and the words they left full are checked again. */
    suspend fun arrived(racer: Racer) {
        rooms.changed(racer.lobbyId)
        if (racer.proved) recheck(racer, Duration.ZERO)
    }

    /** The host starts a race; [ended] names the puzzle of the one it ends, required while nobody has won it. */
    suspend fun start(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId?,
        ended: UUID? = null,
    ): UseCaseOutcome<Race> = startRace.byHost(lobbyId, sessionId, userId, ended, rooms.startTurn(lobbyId)) { rooms.racers(lobbyId) }

    suspend fun write(
        racer: Racer,
        position: Position,
        letter: Letter?,
        puzzleId: UUID?,
    ): UseCaseOutcome<Race> {
        val turn = rooms.letterTurn(racer.lobbyId, racer.playerId)
        return writeLetter(racer.lobbyId, racer.sessionId, racer.playerId, racer.proved, position, letter, puzzleId, turn)
            .also { if (it.unchecked()) recheck(racer, recheckPause) }
    }

    suspend fun giveUp(
        racer: Racer,
        puzzleId: UUID,
    ): UseCaseOutcome<Race> =
        giveUpRace(racer.lobbyId, racer.playerId, racer.proved, puzzleId)
            .also { if (it is UseCaseOutcome.Success) rooms.changed(racer.lobbyId, RaceEvent.GIVE_UP) }

    // One series of checks per player, slower after a while but for as long as they are there; a new need gives it its quick tries again.
    private fun recheck(
        racer: Racer,
        wait: Duration,
    ) {
        val key = racer.lobbyId to racer.playerId
        if (checksLeft.put(key, RECHECKS) != null) return
        scope.launch {
            delay(wait)
            while (true) {
                val left = checksLeft.computeIfPresent(key) { _, left -> maxOf(left - 1, 0) } ?: return@launch
                val over = checkAgain(racer) || (left == 0 && racer.playerId !in sessions.provedPlayers(racer.lobbyId))
                if (over && checksLeft.remove(key, left)) return@launch
                delay(if (left > 0) recheckPause else SLOW_RECHECK_PAUSE)
            }
        }
    }

    private suspend fun checkAgain(racer: Racer): Boolean =
        try {
            val turn = rooms.letterTurn(racer.lobbyId, racer.playerId)
            !writeLetter.recheck(racer.lobbyId, racer.sessionId, racer.playerId, racer.proved, turn).unchecked()
        } catch (cause: CancellationException) {
            throw cause
        } catch (cause: Exception) {
            // The type only: a message may quote a player's letters (ADR-0133).
            log.warn("race.recheck_failed lobbyId={} cause={}", racer.lobbyId.value, cause.javaClass.name)
            false
        }

    private fun UseCaseOutcome<Race>.unchecked() = this is UseCaseOutcome.Success && LobbyEvent.WordsUnchecked in result.events

    private companion object {
        const val RECHECKS = 3
        val RECHECK_PAUSE = 5.seconds
        val SLOW_RECHECK_PAUSE = 30.seconds
    }
}
