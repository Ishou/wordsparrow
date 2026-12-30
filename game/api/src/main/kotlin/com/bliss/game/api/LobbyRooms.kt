package com.bliss.game.api

import com.bliss.game.api.dto.RaceDto
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.mapper.seenBy
import com.bliss.game.api.mapper.toDto
import com.bliss.game.api.routes.publish
import com.bliss.game.api.routes.publishTo
import com.bliss.game.api.routes.toLobbyStateFrame
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleFetchException
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.usecases.RaceTurn
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import io.ktor.server.websocket.DefaultWebSocketServerSession
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration.Companion.seconds

/** Tells the players of a lobby where it is, one frame at a time and from what is stored just then, and runs the countdown of a race (ADR-0133 §3, §5). */
class LobbyRooms(
    private val lobbies: LobbyRepository,
    private val races: RaceRepository,
    private val sessions: SessionManager,
    private val startRace: StartRaceUseCase,
    private val clock: Clock,
    private val scope: CoroutineScope,
) {
    private val log = LoggerFactory.getLogger(LobbyRooms::class.java)

    private class Countdown(
        val puzzleId: UUID,
        val at: Instant,
    ) {
        var job: Job? = null
    }

    private class Room {
        val turn = Mutex()

        // Changed only inside the map's compute, which decides when the room may go.
        var users = 0

        @Volatile
        var countdown: Countdown? = null

        /** Players lost for less than the grace, thus still present; each with the loss that counts. */
        val away = ConcurrentHashMap<PlayerId, Any>()

        /** Somebody present was playing the last time we looked, so a departure may be what ends the race. */
        @Volatile
        var played = false

        /** The puzzle after which no race starts by itself any more: grid gave none in time. */
        @Volatile
        var leftToHost: UUID? = null
    }

    private val rooms = ConcurrentHashMap<LobbyId, Room>()

    /** The players present who have proved who they are. Reads memory only and waits for nobody: a start calls it under the lobby's lock. */
    fun racers(lobbyId: LobbyId): Set<PlayerId> = sessions.provedPlayers(lobbyId) + rooms[lobbyId]?.away?.keys.orEmpty()

    /** Sends the lobby to all its connections, each with what it may see. */
    suspend fun snapshot(lobbyId: LobbyId) =
        inTurn(lobbyId) { room ->
            snapshotFor(lobbyId, room)?.let { frameFor -> sessions.sendEach(lobbyId, frameFor) }
        }

    /** Sends the lobby to [session] alone. */
    suspend fun snapshotTo(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ) = inTurn(lobbyId) { room ->
        snapshotFor(lobbyId, room)?.let { frameFor -> sessions.sendTo(lobbyId, session, frameFor(sessions.recipientOf(lobbyId, session))) }
    }

    /** To call after each change that the standings may show; does nothing outside a race. */
    suspend fun changed(
        lobbyId: LobbyId,
        event: RaceEvent = RaceEvent.ARRIVAL,
    ) = inTurn(lobbyId) { room -> tell(lobbyId, room, event) }

    /** The turn of a start: `gameStarted` to everybody, then the standings. */
    fun startTurn(lobbyId: LobbyId): RaceTurn =
        turn(lobbyId) { room, started ->
            sessions.publish(lobbyId, started.result.events)
            tell(lobbyId, room, RaceEvent.ARRIVAL)
        }

    /** The turn of a letter of [playerId]: its events to them alone, then the standings if a word is locked. */
    fun letterTurn(
        lobbyId: LobbyId,
        playerId: PlayerId,
    ): RaceTurn =
        turn(lobbyId) { room, written ->
            // Read again: the host may have started the next race during the check, and a letter of the last one must not land in it.
            val current = races.findRace(lobbyId)?.puzzleId() ?: return@turn
            if (written.result.value.puzzleId() != current) return@turn
            sessions.publishTo(lobbyId, playerId, written.result.events)
            when {
                written.result.events.any { it is LobbyEvent.GameSolved } -> tell(lobbyId, room, RaceEvent.FINISH)
                written.result.events.any { it is LobbyEvent.WordLocked } -> tell(lobbyId, room, RaceEvent.ARRIVAL)
            }
        }

    /** Runs [erase], which removes the data of a player from every lobby, then tells the races they were in, even those they had left. */
    suspend fun <T> erasing(
        sessionId: SessionId,
        userId: UserId?,
        erase: suspend () -> T,
    ): T {
        fun Player.erased() = this.sessionId == sessionId && (this.userId == null || this.userId == userId)

        fun Race.concerned() = (lobby.players.values + grids.values.map { it.player }).any { it.erased() }
        val concerned = sessions.raceLobbies().filter { races.findRace(it)?.concerned() == true }
        return erase().also { concerned.forEach { changed(it, RaceEvent.DEPARTURE) } }
    }

    private fun Race.puzzleId(): UUID? = lobby.game?.puzzle?.id

    /** What the race of [lobbyId] shows; null outside a race. */
    suspend fun race(lobbyId: LobbyId): RaceDto? = races.findRace(lobbyId)?.let { shown(it, racers(lobbyId), rooms[lobbyId]) }

    /** Keeps [playerId] present for the time of the grace. Gives what [absent] needs to end it. */
    fun lost(
        lobbyId: LobbyId,
        playerId: PlayerId,
    ): Any =
        Any().also { loss ->
            rooms.compute(lobbyId) { _, room -> (room ?: Room()).also { it.away[playerId] = loss } }
        }

    /** The grace that began with [loss] is over. */
    suspend fun absent(
        lobbyId: LobbyId,
        playerId: PlayerId,
        loss: Any,
    ) = inTurn(lobbyId) { room ->
        if (room.away.remove(playerId, loss) && playerId !in racers(lobbyId)) tell(lobbyId, room, RaceEvent.ABSENCE)
    }

    private fun turn(
        lobbyId: LobbyId,
        announce: suspend (Room, UseCaseOutcome.Success<Race>) -> Unit,
    ) = RaceTurn { step ->
        inTurn(lobbyId) { room -> step().also { if (it is UseCaseOutcome.Success) announce(room, it) } }
    }

    private suspend fun <T> inTurn(
        lobbyId: LobbyId,
        block: suspend (Room) -> T,
    ): T {
        val room = rooms.compute(lobbyId) { _, room -> (room ?: Room()).also { it.users++ } }!!
        try {
            // Once a change is stored the others must hear of it, even if the connection that made it is gone.
            return withContext(NonCancellable) { room.turn.withLock { block(room) } }
        } finally {
            rooms.computeIfPresent(lobbyId) { _, _ ->
                room.users--
                room.takeIf { it.needed(lobbyId) }
            }
        }
    }

    /** To call when a connection to [lobbyId] has gone: without any, nothing is remembered. */
    fun disconnected(lobbyId: LobbyId) {
        rooms.computeIfPresent(lobbyId) { _, room -> room.takeIf { it.needed(lobbyId) } }
    }

    private fun Room.needed(lobbyId: LobbyId) =
        users > 0 || countdown != null || away.isNotEmpty() || ((played || leftToHost != null) && sessions.connectedCount(lobbyId) > 0)

    private suspend fun snapshotFor(
        lobbyId: LobbyId,
        room: Room,
    ): ((Recipient?) -> ServerToClientFrame)? {
        val race = races.findRace(lobbyId)
        val lobby = race?.lobby ?: lobbies.findById(lobbyId) ?: return null
        sessions.markRace(lobbyId, lobby.mode == LobbyMode.RACE)
        val presence = sessions.getPresence(lobbyId)
        if (race == null) return lobby.toLobbyStateFrame(presence).let { frame -> { frame } }
        val shown = shown(race, racers(lobbyId), room)
        // Letters go to their own player only, once this connection has proved to be that player (ADR-0133 §7).
        return { to -> race.seenBy(to?.takeIf { it.proved }?.playerId).toLobbyStateFrame(presence, shown) }
    }

    private suspend fun tell(
        lobbyId: LobbyId,
        room: Room,
        event: RaceEvent,
    ) {
        val race = races.findRace(lobbyId)
        val racers = racers(lobbyId)
        count(lobbyId, room, race, event, racers)
        race?.let { shown(it, racers, room) }?.let { sessions.broadcast(lobbyId, ServerToClientFrame.RaceState(it)) }
    }

    private fun shown(
        race: Race,
        racers: Set<PlayerId>,
        room: Room?,
    ): RaceDto? =
        race.toDto(
            racers,
            room?.countdown?.takeIf { it.puzzleId == race.puzzleId() }?.at,
        )

    private fun count(
        lobbyId: LobbyId,
        room: Room,
        race: Race?,
        event: RaceEvent,
        racers: Set<PlayerId>,
    ) {
        val puzzleId = race?.puzzleId()
        val current = room.countdown?.takeIf { it.puzzleId == puzzleId }
        val left = event == RaceEvent.DEPARTURE || event == RaceEvent.ABSENCE
        val counted = if (left && !room.played) RaceEvent.ARRIVAL else event
        when {
            race?.standings(racers).orEmpty().any { it.playing } -> room.played = true
            event != RaceEvent.ARRIVAL -> room.played = false
        }
        val next = race?.takeIf { puzzleId != room.leftToHost }?.nextStartAt(current?.at, counted, racers, clock.now())
        if (current != null && current.at == next) return
        room.countdown?.job?.cancel()
        room.countdown = if (puzzleId == null || next == null) null else Countdown(puzzleId, next).also { begin(lobbyId, it) }
    }

    private fun begin(
        lobbyId: LobbyId,
        countdown: Countdown,
    ) {
        countdown.job =
            scope.launch {
                delay(Duration.between(clock.now(), countdown.at).toMillis())
                // From here on the countdown is over: stopping it would only cut the start short.
                val due = inTurn(lobbyId) { room -> (room.countdown === countdown).also { if (it) room.countdown = null } }
                if (due) startNext(lobbyId, countdown.puzzleId)
            }
    }

    private suspend fun startNext(
        lobbyId: LobbyId,
        ended: UUID,
    ) {
        repeat(TRIES) { tried ->
            val failure =
                try {
                    // Refused: the race has changed meanwhile, and nobody is left in front of a countdown that is over.
                    if (startRace.byCountdown(
                            lobbyId,
                            ended,
                            startTurn(lobbyId),
                        ) { racers(lobbyId) } is UseCaseOutcome.Failure
                    ) {
                        changed(lobbyId)
                    }
                    return
                } catch (cause: CancellationException) {
                    throw cause
                } catch (cause: Exception) {
                    cause
                }
            // The type only: a message may quote a player's letters (ADR-0133).
            log.error("race.next_start_failed lobbyId={} cause={}", lobbyId.value, failure.javaClass.name)
            if (tried == 0) changed(lobbyId)
            if (tried < TRIES - 1) delay(maxOf(RETRY_PAUSE, (failure as? PuzzleFetchException)?.retryAfter ?: RETRY_PAUSE))
            // Somebody has played since, and that race has its own countdown.
            if (rooms[lobbyId]?.countdown != null) return
        }
        inTurn(lobbyId) { room ->
            room.leftToHost = ended
            tell(lobbyId, room, RaceEvent.ARRIVAL)
        }
    }

    private companion object {
        const val TRIES = 4
        val RETRY_PAUSE = 5.seconds
    }
}
