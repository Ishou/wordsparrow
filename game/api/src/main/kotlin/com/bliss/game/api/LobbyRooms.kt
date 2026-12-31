package com.bliss.game.api

import com.bliss.game.api.dto.RaceDto
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.mapper.seenBy
import com.bliss.game.api.mapper.toDto
import com.bliss.game.api.routes.DEFAULT_RECONNECT_GRACE
import com.bliss.game.api.routes.publish
import com.bliss.game.api.routes.publishTo
import com.bliss.game.api.routes.toErrorFrame
import com.bliss.game.api.routes.toLobbyStateFrame
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleFetchException
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.usecases.LobbyTurn
import com.bliss.game.application.usecases.RaceTurn
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.websocket.CloseReason
import io.ktor.websocket.close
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
    private val grace: kotlin.time.Duration = DEFAULT_RECONNECT_GRACE,
) {
    private val log = LoggerFactory.getLogger(LobbyRooms::class.java)

    /** When this server took its first connection. Players of the former one come over in the minute that follows. */
    @Volatile
    private var openedAt: Instant? = null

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
        val away = ConcurrentHashMap<Recipient, Any>()

        /** Seated when the server restarted and not back yet: shown as present for the grace, but no start counts them. */
        @Volatile
        var awaited: Set<PlayerId> = emptySet()

        /** Its race has been looked at since the server started or since everybody left. */
        @Volatile
        var known = false

        /** Somebody present was playing the last time we looked, so a departure may be what ends the race. */
        @Volatile
        var played = false

        /** The countdown that is over and whose start is being tried; a newer one takes its place. */
        @Volatile
        var trying: Countdown? = null

        /** The puzzle after which no race starts by itself while the host is there: grid gave none in time. */
        @Volatile
        var leftToHost: UUID? = null
    }

    private val rooms = ConcurrentHashMap<LobbyId, Room>()

    /** The players present who have proved who they are. Reads memory only and waits for nobody: a start calls it under the lobby's lock. */
    fun racers(lobbyId: LobbyId): Set<PlayerId> = sessions.provedPlayers(lobbyId) + awayRacers(lobbyId)

    /** Seated in the waiting room without a connection for longer than the grace. Whoever comes over from the former server has the first minute. */
    fun absentees(lobby: Lobby): Set<PlayerId> {
        if (lobby.state != LobbyLifecycleState.WAITING || takingOver()) return emptySet()
        val there = sessions.joined(lobby.id).values + rooms[lobby.id]?.away?.keys.orEmpty()
        val graceAgo = clock.now().minusMillis(grace.inWholeMilliseconds)
        return lobby.players.filterValues { player -> !player.joinedAt.isAfter(graceAgo) && there.none { it.sitsAs(player) } }.keys
    }

    /** Signing in changes who holds the seat, not the session of a connection already open. */
    private fun Recipient.sitsAs(player: Player) = playerId == player.playerId || (!sessionId.isReserved() && sessionId == player.sessionId)

    private fun awayRacers(lobbyId: LobbyId): Set<PlayerId> =
        rooms[lobbyId]
            ?.away
            ?.keys
            .orEmpty()
            .filter { it.proved }
            .mapTo(mutableSetOf()) { it.playerId }

    private fun Room?.present(lobbyId: LobbyId) = racers(lobbyId) + this?.awaited.orEmpty()

    /** Sends the lobby to all its connections, each with what it may see. */
    suspend fun snapshot(lobbyId: LobbyId) = inTurn(lobbyId) { room -> snapshotToAll(lobbyId, room) }

    private suspend fun snapshotToAll(
        lobbyId: LobbyId,
        room: Room,
    ) = snapshotFor(lobbyId, room)?.let { frameFor -> sessions.sendEach(lobbyId, frameFor) }

    /** Sends the lobby to [session] alone. */
    suspend fun snapshotTo(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ) = inTurn(lobbyId) { room ->
        val frameFor = snapshotFor(lobbyId, room)
        // The snapshot may have found this very connection without a seat, and said goodbye to it.
        if (frameFor != null && sessions.isRegistered(lobbyId, session)) {
            sessions.sendTo(lobbyId, session, frameFor(sessions.recipientOf(lobbyId, session)))
        }
    }

    /** After [session] joins: to everybody if the others may believe its player absent, or while players come over from the former server, where the others may have written since. */
    suspend fun joined(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
        backToWait: Boolean = false,
    ) = if (backToWait || takingOver()) snapshot(lobbyId) else snapshotTo(lobbyId, session)

    /** To call when the shared grid is further than this server has told: the former one may have found the word. */
    suspend fun catchUp(lobbyId: LobbyId) {
        if (takingOver()) snapshot(lobbyId)
    }

    private fun takingOver() = clock.now().isBefore(handoverEnd())

    /** To call after each change that the standings may show; does nothing outside a race. */
    suspend fun changed(
        lobbyId: LobbyId,
        event: RaceEvent = RaceEvent.ARRIVAL,
    ) = inTurn(lobbyId) { room -> tell(lobbyId, room, event) }

    /** The turn of a letter or a word of the shared grid: a snapshot read before it is sent before it. */
    fun sharedTurn(lobbyId: LobbyId): LobbyTurn =
        LobbyTurn { step ->
            inTurn(lobbyId) { step().also { if (it is UseCaseOutcome.Success) sessions.publish(lobbyId, it.result.events) } }
        }

    /** The turn of a removal: its connections go first, then the others hear of the departure, and of the new code. */
    suspend fun removalTurn(
        lobbyId: LobbyId,
        step: suspend () -> UseCaseOutcome<Lobby>,
    ): UseCaseOutcome<Lobby> =
        inTurn(lobbyId) { room ->
            step().also { outcome ->
                if (outcome !is UseCaseOutcome.Success) return@also
                val frameFor = snapshotFor(lobbyId, room)
                sessions.publish(lobbyId, outcome.result.events)
                frameFor?.let { sessions.sendEach(lobbyId, it) }
                tell(lobbyId, room, RaceEvent.DEPARTURE)
            }
        }

    /** Tells everybody [events] already stored, before or after a snapshot but never while one is being read. */
    suspend fun announce(
        lobbyId: LobbyId,
        events: List<LobbyEvent>,
    ) = inTurn(lobbyId) { sessions.publish(lobbyId, events) }

    /** Same as above, for a change of host. */
    suspend fun announce(
        lobbyId: LobbyId,
        frame: ServerToClientFrame.OwnershipChanged,
    ) = inTurn(lobbyId) { sessions.broadcast(lobbyId, frame) }

    /** The snapshot does not say it. Read in the turn, so that somebody taking over is told after. */
    suspend fun tellIfWithoutHost(lobbyId: LobbyId) =
        inTurn(lobbyId) {
            if (lobbies.findById(lobbyId)?.hasHost() == false) {
                sessions.broadcast(lobbyId, ServerToClientFrame.OwnershipChanged(lobbyId.value, null, null))
            }
        }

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
            val current = races.findRace(lobbyId) ?: return@turn
            if (written.result.value.puzzleId() != current.puzzleId()) return@turn
            val letters = current.grids[playerId]?.entries.orEmpty()
            // A letter replaced meanwhile from another device is told by the one that replaced it.
            val told = written.result.events.filterNot { it is LobbyEvent.CellUpdated && it.letter != letters[it.position]?.letter }
            sessions.publishTo(lobbyId, playerId, told)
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

    /** What the race of [lobby] shows, read again; null outside a race. */
    suspend fun race(lobby: Lobby): RaceDto? {
        if (lobby.mode != LobbyMode.RACE) return null
        return races.findRace(lobby.id)?.let { shown(it, rooms[lobby.id].present(lobby.id), rooms[lobby.id]) }
    }

    /** Keeps [player] present for the time of the grace. Gives what [absent] needs to end it. */
    fun lost(
        lobbyId: LobbyId,
        player: Recipient,
    ): Any =
        Any().also { loss ->
            rooms.compute(lobbyId) { _, room ->
                (room ?: Room()).also {
                    it.away[player] = loss
                    it.awaited -= player.playerId
                }
            }
        }

    /** The grace that began with [loss] is over. */
    suspend fun absent(
        lobbyId: LobbyId,
        player: Recipient,
        loss: Any,
    ) {
        if (!inTurn(lobbyId) { it.away.remove(player, loss) }) return
        var tried = 0
        while (true) {
            try {
                return inTurn(lobbyId) { room -> tellAbsence(lobbyId, room, player) }
            } catch (cause: CancellationException) {
                throw cause
            } catch (cause: Exception) {
                log.warn("lobby.absence_not_told lobbyId={} cause={}", lobbyId.value, cause.javaClass.name)
                if (++tried == TRIES) return
                delay(RETRY_PAUSE)
            }
        }
    }

    private suspend fun tellAbsence(
        lobbyId: LobbyId,
        room: Room,
        player: Recipient,
    ) {
        if (player.playerId in racers(lobbyId)) return
        tell(lobbyId, room, RaceEvent.ABSENCE)
        val lobby = lobbies.findById(lobbyId) ?: return
        if (absentees(lobby).any { player.sitsAs(lobby.players.getValue(it)) }) snapshotToAll(lobbyId, room)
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
        users > 0 || countdown != null || away.isNotEmpty() || awaited.isNotEmpty() || (known && sessions.connectedCount(lobbyId) > 0)

    private suspend fun snapshotFor(
        lobbyId: LobbyId,
        room: Room,
    ): ((Recipient?) -> ServerToClientFrame)? {
        // Before the lobby: a seat is stored before its connection counts as joined, so the lobby read next has it.
        val joined = sessions.joined(lobbyId)
        val race = races.findRace(lobbyId)
        val lobby = race?.lobby ?: lobbies.findById(lobbyId) ?: return null
        dismissSeatless(lobby, joined)
        sessions.markRace(lobbyId, lobby.mode == LobbyMode.RACE)
        val presence = sessions.getPresence(lobbyId)
        if (race == null) {
            val told = lobby.toLobbyStateFrame(presence, seated = true, absent = absentees(lobby))
            val toOthers = told.copy(code = null)
            return { to -> if (lobby.seats(to)) told else toOthers }
        }
        resume(race, room)
        val shown = shown(race, room.present(lobbyId), room)
        val absent = absentees(lobby)
        // Letters go to their own player only, once this connection has proved to be that player (ADR-0133 §7).
        return { to -> race.seenBy(to?.takeIf { it.proved }?.playerId).toLobbyStateFrame(presence, shown, lobby.seats(to), absent) }
    }

    private fun Lobby.seats(recipient: Recipient?) = recipient != null && isSeated(recipient.playerId, recipient.sessionId)

    private suspend fun dismissSeatless(
        lobby: Lobby,
        joined: Map<DefaultWebSocketServerSession, Recipient>,
    ) = joined.filterValues { !lobby.seats(it) }.forEach { (session, recipient) ->
        lobby.seatBySession(recipient.sessionId)?.let { awaitReturn(lobby.id, recipient.copy(playerId = it.playerId)) }
        sessions.unregister(lobby.id, session)
        FAREWELL.forEach { sessions.sendTo(lobby.id, session, it) }
        // Closing waits for the network, and the turn must not.
        scope.launch { session.close(CloseReason(CloseReason.Codes.NORMAL, "no seat")) }
    }

    /** [player] signed in elsewhere: sent back, their connection returns under the account, which stays present meanwhile. */
    private fun awaitReturn(
        lobbyId: LobbyId,
        player: Recipient,
    ) {
        val loss = lost(lobbyId, player)
        scope.launch {
            delay(grace)
            if (!sessions.leaving) absent(lobbyId, player, loss)
        }
    }

    private fun handoverEnd(): Instant = (openedAt ?: clock.now().also(::open)) + HANDOVER

    /** Once the former server is gone, a seat it took away without this one knowing still has its connection here, and whoever has not come over is absent. */
    private fun open(now: Instant) {
        openedAt = now
        scope.launch {
            delay(HANDOVER.toMillis())
            for (lobbyId in sessions.connectedLobbies()) {
                try {
                    inTurn(lobbyId) { room ->
                        val joined = sessions.joined(lobbyId)
                        val lobby = lobbies.findById(lobbyId) ?: return@inTurn
                        dismissSeatless(lobby, joined)
                        if (absentees(lobby).isNotEmpty()) snapshotToAll(lobbyId, room)
                    }
                } catch (cause: CancellationException) {
                    throw cause
                } catch (cause: Exception) {
                    log.warn("lobby.handover_check_failed lobbyId={} cause={}", lobbyId.value, cause.javaClass.name)
                }
            }
        }
    }

    /** A restart cuts everybody at once: whoever has not come back yet is lost since now, and their absence counts like any other. */
    private fun resume(
        race: Race,
        room: Room,
    ) {
        val lobby = race.lobby
        if (room.known || sessions.connectedCount(lobby.id) == 0) return
        room.known = true
        if (lobby.game == null || lobby.lastActivityAt.isAfter(handoverEnd())) return
        room.played = true
        room.awaited = lobby.players.keys - racers(lobby.id)
        scope.launch {
            delay(grace)
            inTurn(lobby.id) { now ->
                val gone = now.awaited - racers(lobby.id)
                now.awaited = emptySet()
                if (gone.isNotEmpty()) tell(lobby.id, now, RaceEvent.ABSENCE)
            }
        }
    }

    private suspend fun tell(
        lobbyId: LobbyId,
        room: Room,
        event: RaceEvent,
    ) {
        val race = races.findRace(lobbyId)
        race?.let { resume(it, room) }
        val present = room.present(lobbyId)
        count(lobbyId, room, race, event, present)
        race?.let { shown(it, present, room) }?.let { sessions.broadcast(lobbyId, ServerToClientFrame.RaceState(it)) }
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
        present: Set<PlayerId>,
    ) {
        val puzzleId = race?.puzzleId()
        val current = room.countdown?.takeIf { it.puzzleId == puzzleId }
        val departure = event == RaceEvent.DEPARTURE || event == RaceEvent.ABSENCE
        val counted = if (departure && !room.played) RaceEvent.ARRIVAL else event
        when {
            race?.standings(present).orEmpty().any { it.playing } -> room.played = true
            event != RaceEvent.ARRIVAL -> room.played = false
        }
        val quiet = puzzleId == room.trying?.puzzleId && current == null && event != RaceEvent.FINISH && event != RaceEvent.GIVE_UP
        val left = puzzleId == room.leftToHost && race?.hostIsIn(present) == true
        val may = race?.takeUnless { quiet || left }?.takeIf { it.canStart(racers(lobbyId), puzzleId) }
        val next = may?.nextStartAt(current?.at, counted, present, clock.now())
        if (current != null && current.at == next) return
        room.countdown?.job?.cancel()
        room.countdown = if (puzzleId == null || next == null) null else Countdown(puzzleId, next).also { begin(lobbyId, it) }
        if (room.countdown != null) room.trying = null
    }

    private fun begin(
        lobbyId: LobbyId,
        countdown: Countdown,
    ) {
        countdown.job =
            scope.launch {
                delay(Duration.between(clock.now(), countdown.at).toMillis())
                // From here on the countdown is over: stopping it would only cut the start short.
                val due =
                    inTurn(lobbyId) { room ->
                        (room.countdown === countdown).also {
                            if (it) {
                                room.countdown = null
                                room.trying = countdown
                            }
                        }
                    }
                if (due) startNext(lobbyId, countdown)
            }
    }

    /** Tries until a race starts, or nobody waits for one: after a few tries, a host who is there decides. */
    private suspend fun startNext(
        lobbyId: LobbyId,
        over: Countdown,
    ) {
        var tried = 0
        var pause = RETRY_PAUSE
        while (true) {
            try {
                if (tried == 1) changed(lobbyId)
                if (tried > 0) delay(pause)
                // Somebody has played since, and that race has its own countdown.
                if (rooms[lobbyId]?.trying !== over) return
                if (tried >= TRIES && leaveToHost(lobbyId, over)) return
                // Refused: the race has changed, or too few players are left.
                if (startRace.byCountdown(
                        lobbyId,
                        over.puzzleId,
                        startTurn(lobbyId),
                    ) { racers(lobbyId) } is UseCaseOutcome.Failure
                ) {
                    stopTrying(lobbyId, over)
                }
                return
            } catch (cause: CancellationException) {
                throw cause
            } catch (cause: Exception) {
                // The type only: a message may quote a player's letters (ADR-0133).
                log.error("race.next_start_failed lobbyId={} cause={}", lobbyId.value, cause.javaClass.name)
                val asked = (cause as? PuzzleFetchException)?.retryAfter ?: RETRY_PAUSE
                pause = maxOf(asked, if (++tried < TRIES) RETRY_PAUSE else SLOW_RETRY_PAUSE)
            }
        }
    }

    private suspend fun leaveToHost(
        lobbyId: LobbyId,
        over: Countdown,
    ): Boolean =
        inTurn(lobbyId) { room ->
            val hostIsHere = races.findRace(lobbyId)?.hostIsIn(racers(lobbyId)) == true
            if (hostIsHere && room.trying === over) {
                room.leftToHost = over.puzzleId
                room.trying = null
                tell(lobbyId, room, RaceEvent.ARRIVAL)
            }
            hostIsHere
        }

    private suspend fun stopTrying(
        lobbyId: LobbyId,
        over: Countdown,
    ) = inTurn(lobbyId) { room ->
        if (room.trying === over) room.trying = null
        tell(lobbyId, room, RaceEvent.ARRIVAL)
    }

    private companion object {
        val HANDOVER: Duration = Duration.ofMinutes(1)
        val FAREWELL = listOf(ServerToClientFrame.SeatGone, UseCaseError.WrongCode.toErrorFrame())
        const val TRIES = 4
        val RETRY_PAUSE = 5.seconds
        val SLOW_RETRY_PAUSE = 30.seconds
    }
}
