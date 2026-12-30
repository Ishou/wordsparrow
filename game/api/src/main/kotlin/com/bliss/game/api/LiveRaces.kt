package com.bliss.game.api

import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.EnterRaceUseCase
import com.bliss.game.application.usecases.GiveUpRaceUseCase
import com.bliss.game.application.usecases.RemovePlayerUseCase
import com.bliss.game.application.usecases.SetModeUseCase
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.application.usecases.WriteRaceLetterUseCase
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.CoroutineScope
import org.slf4j.LoggerFactory
import java.util.UUID
import kotlin.time.Duration

/** What the players of a race do over their connections (ADR-0133). Whoever must hear of it has been told when a call returns. */
class LiveRaces(
    lobbies: LobbyRepository,
    races: RaceRepository,
    private val sessions: SessionManager,
    puzzles: PuzzleProvider,
    words: WordValidator,
    clock: Clock,
    scope: CoroutineScope,
    analytics: AnalyticsEventSink = AnalyticsEventSink.Noop,
    private val recheckPause: Duration = WordRechecks.PAUSE,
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

    private val removePlayer = RemovePlayerUseCase(lobbies, races, clock)

    val setMode = SetModeUseCase(lobbies, clock)
    val rooms = LobbyRooms(lobbies, races, sessions, startRace, clock, scope)

    private val rechecks =
        WordRechecks<Pair<LobbyId, PlayerId>>(scope, recheckPause) { (lobbyId), cause ->
            log.warn("race.recheck_failed lobbyId={} cause={}", lobbyId.value, cause)
        }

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
            .also {
                if (it.unchecked()) recheck(racer, recheckPause)
                if (it.wasBehind()) rooms.catchUp(racer.lobbyId)
            }
    }

    suspend fun giveUp(
        racer: Racer,
        puzzleId: UUID,
    ): UseCaseOutcome<Race> =
        giveUpRace(racer.lobbyId, racer.playerId, racer.proved, puzzleId)
            .also { if (it is UseCaseOutcome.Success) rooms.changed(racer.lobbyId, RaceEvent.GIVE_UP) }

    /** The host removes [removed], in a race or not. */
    suspend fun remove(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId?,
        removed: PlayerId,
    ): UseCaseOutcome<Lobby> = rooms.removalTurn(lobbyId) { removePlayer(lobbyId, sessionId, userId, removed) }

    private fun recheck(
        racer: Racer,
        wait: Duration,
    ) = rechecks.ask(racer.lobbyId to racer.playerId, wait, { racer.playerId in sessions.provedPlayers(racer.lobbyId) }) {
        val turn = rooms.letterTurn(racer.lobbyId, racer.playerId)
        val outcome = writeLetter.recheck(racer.lobbyId, racer.sessionId, racer.playerId, racer.proved, turn)
        if (outcome.settledBefore()) rooms.catchUp(racer.lobbyId)
        !outcome.unchecked()
    }
}
