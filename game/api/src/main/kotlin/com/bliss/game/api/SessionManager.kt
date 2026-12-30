package com.bliss.game.api

import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.websocket.CloseReason
import io.ktor.websocket.close
import io.ktor.websocket.send
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import org.slf4j.Logger
import org.slf4j.LoggerFactory
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/**
 * In-process registry of WebSocket sessions keyed by lobby. Single-replica
 * deployment per ADR-0018 §3 keeps this in the JVM heap — no Redis / pub-sub
 * needed for v1.
 *
 * Concurrency model: the outer [connections] map uses a [ConcurrentHashMap]
 * for lock-free reads of the per-lobby session sets. Each lobby's session
 * set is itself a concurrent set (`Collections.newSetFromMap(ConcurrentHashMap)`)
 * so iteration during [broadcast] does not require any external lock. The
 * per-lobby [perLobbyLock] guards the *cleanup race* between the last
 * `unregister` and a concurrent `register` — without it, a registering
 * coroutine could observe an empty set that is then removed from the outer
 * map, leaving the new registration orphaned. The same lock also serialises
 * mutations to [sessionToSessionId] / [sessionIdToSessions] so the
 * "is this player still connected?" predicate ([isSessionConnected]) can be
 * answered atomically against an outgoing `unregister`.
 */
class SessionManager(
    private val log: Logger = LoggerFactory.getLogger(SessionManager::class.java),
    private val json: Json = DEFAULT_JSON,
) {
    private data class Bound(
        val sessionId: String,
        val proved: Boolean,
    )

    private val connections = ConcurrentHashMap<LobbyId, MutableSet<DefaultWebSocketServerSession>>()
    private val perLobbyLock = ConcurrentHashMap<LobbyId, Any>()

    // Ephemeral cursor map per ADR-0018 §9 (Presence). Outer key is the lobby,
    // inner key is the player's sessionId. Lives only in the JVM heap; not
    // persisted, not replicated, not domain. Two-level ConcurrentHashMap is
    // sufficient: every operation is a single put / single remove keyed by
    // sessionId, so per-key atomicity is what the inner map already provides.
    // No additional locking is added — the [perLobbyLock] above guards a
    // *different* invariant (cleanup-vs-register race on `connections` /
    // `sessionIdToSessions`). Stale presence is cleaned up in [unregister]
    // when the per-session entry is dropped, and the entire per-lobby map
    // is dropped when the lobby's connection set empties (the same trigger
    // that prunes [connections]).
    private val presenceState = ConcurrentHashMap<LobbyId, ConcurrentHashMap<String, PresencePosition>>()

    // Per-lobby reverse index: which sessionId is each connected socket
    // identified as? Populated by [bindSession] after a successful joinLobby
    // and cleared by [unregister]. The route uses this to answer "did the
    // disconnect drop the LAST socket for this player, or is another tab of
    // the same browser still attached?" — the multi-tab desync that PR #lobby-state-sync
    // fixes hinged on broadcasting `playerLeft` even when another tab still
    // held the slot.
    private val sessionToSessionId = ConcurrentHashMap<LobbyId, MutableMap<DefaultWebSocketServerSession, Bound>>()
    private val sessionIdToSessions = ConcurrentHashMap<LobbyId, MutableMap<String, MutableSet<DefaultWebSocketServerSession>>>()

    // Lobbies in race mode, where nobody may learn which cell another looks at (ADR-0133 §2).
    private val races: MutableSet<LobbyId> = ConcurrentHashMap.newKeySet()

    // Cross-lobby user → sockets index for revocation; anonymous sockets are not indexed.
    private val userIdToSessions = ConcurrentHashMap<UserId, MutableSet<DefaultWebSocketServerSession>>()
    private val sessionToUserId = ConcurrentHashMap<DefaultWebSocketServerSession, UserId>()

    private fun lockFor(lobbyId: LobbyId): Any = perLobbyLock.computeIfAbsent(lobbyId) { Any() }

    /**
     * Adds [session] to the lobby's session set. Returns `true` if the session
     * was a new entry, `false` if it was already registered (idempotent).
     */
    fun register(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ): Boolean =
        synchronized(lockFor(lobbyId)) {
            val set =
                connections.computeIfAbsent(lobbyId) {
                    Collections.newSetFromMap(ConcurrentHashMap())
                }
            set.add(session)
        }

    /**
     * Removes [session] from the lobby's session set. If the lobby's set
     * becomes empty, the lobby entry is removed from both maps to keep
     * memory bounded. Returns the sessionId previously bound to [session]
     * via [bindSession] (or `null` if no joinLobby had been processed for
     * this socket yet) so callers can decide whether the disconnect
     * ended the last socket for that player.
     */
    fun unregister(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ): String? =
        synchronized(lockFor(lobbyId)) {
            val boundSessionId = sessionToSessionId[lobbyId]?.remove(session)?.sessionId
            if (boundSessionId != null) {
                val byId = sessionIdToSessions[lobbyId]
                val sockets = byId?.get(boundSessionId)
                if (sockets != null) {
                    sockets.remove(session)
                    if (sockets.isEmpty()) byId.remove(boundSessionId)
                }
                if (byId != null && byId.isEmpty()) sessionIdToSessions.remove(lobbyId)
                if (sessionToSessionId[lobbyId]?.isEmpty() == true) sessionToSessionId.remove(lobbyId)
                // Drop the player's presence entry once the LAST socket for the
                // sessionId is gone — multi-tab close MUST keep presence
                // visible while another tab is still attached.
                if (byId?.get(boundSessionId)?.isNotEmpty() != true) {
                    presenceState[lobbyId]?.remove(boundSessionId)
                }
            }
            val set = connections[lobbyId] ?: return@synchronized boundSessionId
            set.remove(session)
            val boundUserId = sessionToUserId.remove(session)
            if (boundUserId != null) {
                userIdToSessions[boundUserId]?.let { sockets ->
                    sockets.remove(session)
                    if (sockets.isEmpty()) userIdToSessions.remove(boundUserId)
                }
            }
            if (set.isEmpty()) {
                connections.remove(lobbyId)
                perLobbyLock.remove(lobbyId)
                // Last socket for the lobby is gone — drop the whole presence
                // map for this lobby. Covers both "last player left" and the
                // GC-evicted-while-clients-disconnected case (presence is
                // freed at most one disconnect after the lobby is gone).
                presenceState.remove(lobbyId)
                races.remove(lobbyId)
            }
            boundSessionId
        }

    /** Indexes [session] under [userId] for revocation; idempotent, anonymous sockets are not bound. */
    fun bindUserId(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
        userId: UserId,
    ) {
        synchronized(lockFor(lobbyId)) {
            val previous = sessionToUserId.put(session, userId)
            if (previous != null && previous != userId) {
                userIdToSessions[previous]?.let { sockets ->
                    sockets.remove(session)
                    if (sockets.isEmpty()) userIdToSessions.remove(previous)
                }
            }
            userIdToSessions
                .computeIfAbsent(userId) { Collections.newSetFromMap(ConcurrentHashMap()) }
                .add(session)
        }
    }

    /** True once this server is being replaced: nobody new comes in, and nobody it cuts is lost or absent. */
    @Volatile
    var leaving = false
        private set

    /** Closes every connection once the frame it is handling is done, and waits for them for [patience] at most. */
    suspend fun leave(patience: Duration = 3.seconds) {
        leaving = true
        withTimeoutOrNull(patience) {
            for (session in connections.values.flatten()) launch { session.closeForRestart() }
            while (connections.isNotEmpty()) delay(10)
        }
    }

    private suspend fun DefaultWebSocketServerSession.closeForRestart() {
        try {
            close(CloseReason(CloseReason.Codes.SERVICE_RESTART, "restart"))
        } catch (cause: Exception) {
            currentCoroutineContext().ensureActive()
            log.warn("ws.restart.close_failed cause={}", cause.javaClass.name)
        }
    }

    /** Sends [farewell], then GOING_AWAY, to every socket bound to [userId]; returns the count ordered to close. */
    suspend fun closeAllForUser(
        userId: UserId,
        farewell: String,
    ): Int {
        val sockets = userIdToSessions[userId]?.toList().orEmpty()
        var closed = 0
        for (session in sockets) {
            try {
                session.send(farewell)
                session.close(CloseReason(CloseReason.Codes.GOING_AWAY, "session-revoked"))
                closed++
            } catch (cause: Throwable) {
                log.warn(
                    "ws.revoke.close_failed userId={} cause={}",
                    userId.value,
                    cause.javaClass.simpleName,
                )
            }
        }
        return closed
    }

    /**
     * Records that [session] is the transport for the player identified by
     * [sessionId]. Idempotent: re-binding the same pair is a no-op. A
     * second [bindSession] call on the same [session] with a different
     * [sessionId] replaces the prior binding (the route never does this
     * today, but the behavior is documented for future-proofing).
     * [proved] says whether this connection itself has proved to be that player
     * (ADR-0133 §7); another connection of the same player says nothing about it.
     */
    fun bindSession(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
        sessionId: String,
        proved: Boolean = false,
    ) {
        synchronized(lockFor(lobbyId)) {
            val byId = sessionIdToSessions.computeIfAbsent(lobbyId) { ConcurrentHashMap() }
            val bySession = sessionToSessionId.computeIfAbsent(lobbyId) { ConcurrentHashMap() }
            val previous = bySession.put(session, Bound(sessionId, proved))?.sessionId
            if (previous != null && previous != sessionId) {
                byId[previous]?.let { sockets ->
                    sockets.remove(session)
                    if (sockets.isEmpty()) byId.remove(previous)
                }
            }
            byId.computeIfAbsent(sessionId) { Collections.newSetFromMap(ConcurrentHashMap()) }.add(session)
        }
    }

    /**
     * True when at least one currently-registered socket in [lobbyId] is
     * bound to [sessionId]. Drives the route's reconnect-grace decision:
     * if a tab closes but another tab of the same browser is still
     * attached, no `playerLeft` broadcast (and no slot release) is owed.
     */
    fun isSessionConnected(
        lobbyId: LobbyId,
        sessionId: String,
    ): Boolean =
        synchronized(lockFor(lobbyId)) {
            sessionIdToSessions[lobbyId]?.get(sessionId)?.isNotEmpty() == true
        }

    /** True when a live socket in [lobbyId] still maps to the account (ADR-0066 (e)): any lobby socket bound to [userId] when authed, else the per-[sessionId] check. */
    fun isPlayerConnected(
        lobbyId: LobbyId,
        sessionId: String,
        userId: UserId?,
    ): Boolean =
        synchronized(lockFor(lobbyId)) {
            if (userId != null) {
                val lobbySockets = connections[lobbyId] ?: return@synchronized false
                userIdToSessions[userId]?.any { it in lobbySockets } == true
            } else {
                sessionIdToSessions[lobbyId]?.get(sessionId)?.isNotEmpty() == true
            }
        }

    /** Sends [frame] to every session currently registered for [lobbyId]. */
    suspend fun broadcast(
        lobbyId: LobbyId,
        frame: ServerToClientFrame,
    ) {
        sendEach(lobbyId) { frame }
    }

    /**
     * Sends to every session registered for [lobbyId] the frame [frameFor] gives
     * for it: `null` as recipient before joinLobby, `null` as frame for nothing
     * to send.
     *
     * One bad frame or one flaky client never costs the others theirs. The set is
     * iterated via a snapshot copy (`toList`) so concurrent register / unregister
     * calls are safe.
     */
    suspend fun sendEach(
        lobbyId: LobbyId,
        frameFor: (Recipient?) -> ServerToClientFrame?,
    ) {
        val sessions = connections[lobbyId]?.toList() ?: return
        // A frame shared by several sessions is encoded once.
        val payloads = IdentityHashMap<ServerToClientFrame, String>()
        val due =
            sessions.mapNotNull { session ->
                try {
                    val frame = frameFor(recipientOf(lobbyId, session)) ?: return@mapNotNull null
                    session to payloads.getOrPut(frame) { json.encodeToString(ServerToClientFrame.serializer(), frame) }
                } catch (cause: Exception) {
                    // The type only: a message may quote a player's letters (ADR-0133).
                    log.warn("ws.broadcast.frame_failed lobbyId={} cause={}", lobbyId.value, cause.javaClass.name)
                    null
                }
            }
        due.forEach { (session, payload) -> deliver(lobbyId, session, payload) }
    }

    /** Sends [frame] to [session] alone; like [sendEach], it only logs a failure. */
    suspend fun sendTo(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
        frame: ServerToClientFrame,
    ) = deliver(lobbyId, session, json.encodeToString(ServerToClientFrame.serializer(), frame))

    // A send never waits for the network: the ping, not this, cuts a connection that takes nothing.
    private suspend fun deliver(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
        payload: String,
    ) {
        try {
            session.send(payload)
        } catch (cause: Throwable) {
            currentCoroutineContext().ensureActive()
            if (leaving) return
            log.warn("ws.send.failed lobbyId={} cause={}", lobbyId.value, cause.message)
        }
    }

    /** Who [session] sends as; the same identity as the one that writes in the grid (ADR-0066 (e)). Null before joinLobby. */
    fun recipientOf(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ): Recipient? =
        sessionToSessionId[lobbyId]?.get(session)?.let { bound ->
            val sessionId = SessionId(bound.sessionId)
            Recipient(PlayerId.of(sessionToUserId[session], sessionId), sessionId, bound.proved)
        }

    /** The connections of [lobbyId] that have joined it, each with who it sends as. */
    fun joined(lobbyId: LobbyId): Map<DefaultWebSocketServerSession, Recipient> =
        buildMap {
            for (session in connections[lobbyId].orEmpty()) recipientOf(lobbyId, session)?.let { put(session, it) }
        }

    fun isRegistered(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ): Boolean = connections[lobbyId]?.contains(session) == true

    /** The lobbies with at least one connection. */
    fun connectedLobbies(): Set<LobbyId> = connections.keys.toSet()

    /** The players who have proved who they are on at least one live connection of [lobbyId]. */
    fun provedPlayers(lobbyId: LobbyId): Set<PlayerId> = joined(lobbyId).values.filter { it.proved }.mapTo(mutableSetOf()) { it.playerId }

    /** Says whether [lobbyId] is in race mode, from the lobby just read. */
    fun markRace(
        lobbyId: LobbyId,
        race: Boolean,
    ) {
        if (race) races.add(lobbyId) else races.remove(lobbyId)
    }

    fun isRace(lobbyId: LobbyId): Boolean = lobbyId in races

    /** The lobbies in race mode with at least one connection. */
    fun raceLobbies(): Set<LobbyId> = races.toSet()

    fun connectedCount(lobbyId: LobbyId): Int = connections[lobbyId]?.size ?: 0

    /**
     * Upsert the cursor position for [sessionId] inside [lobbyId]. A null
     * [position] (or one whose all three fields are null) is treated as
     * "no focus" and REMOVES the entry from the map — that matches the
     * AsyncAPI semantics where an absent player is "not focused", and lets
     * the wire convey both transient un-focus (clear) and player exit
     * (unregister).
     */
    fun recordPresence(
        lobbyId: LobbyId,
        sessionId: String,
        position: PresencePosition?,
    ) {
        if (isRace(lobbyId) || position == null || (position.row == null && position.column == null && position.direction == null)) {
            presenceState[lobbyId]?.remove(sessionId)
            return
        }
        presenceState
            .computeIfAbsent(lobbyId) { ConcurrentHashMap() }
            .put(sessionId, position)
    }

    /**
     * Snapshot of the connected players of [lobbyId], with their cursor if
     * they have one: absence means "not connected" on the wire. Returns a copy
     * so callers can iterate without observing concurrent mutations.
     */
    fun getPresence(lobbyId: LobbyId): Map<String, PresencePosition> {
        val present = sessionIdToSessions[lobbyId]?.keys.orEmpty().associateWith { NO_FOCUS }
        return if (isRace(lobbyId)) present else present + presenceState[lobbyId].orEmpty()
    }

    /** Tells the lobby that [sessionId] is there, and where unless it is a race. */
    suspend fun broadcastPresence(
        lobbyId: LobbyId,
        sessionId: String,
        position: PresencePosition,
    ) {
        val shown = if (isRace(lobbyId)) NO_FOCUS else position
        broadcast(lobbyId, ServerToClientFrame.PresenceUpdated(sessionId, shown.row, shown.column, shown.direction))
    }

    companion object {
        private val NO_FOCUS = PresencePosition(row = null, column = null, direction = null)

        internal val DEFAULT_JSON: Json =
            Json {
                prettyPrint = false
                ignoreUnknownKeys = true
                explicitNulls = true
                encodeDefaults = true
                classDiscriminator = "type"
            }
    }
}

/** The player behind a connection that has joined, and whether that connection has proved it (ADR-0133 §7). */
data class Recipient(
    val playerId: PlayerId,
    val sessionId: SessionId,
    val proved: Boolean,
)

/**
 * Cursor position carried by [SessionManager.presenceState]. Co-located with
 * the manager because nothing else in the codebase needs it — it is a pure
 * api-layer transport concern (ADR-0018 §9 Presence: ephemeral, not domain).
 * All three fields are nullable mirroring `CellFocusPayload` /
 * `PresenceEntry` on the wire; a position with all three nulls is normalised
 * by [SessionManager.recordPresence] to "remove the entry".
 *
 * `direction` is the wire enum string (`across` | `down`) — kept as a raw
 * String so this file does not import `com.bliss.game.domain.*`.
 */
data class PresencePosition(
    val row: Int?,
    val column: Int?,
    val direction: String?,
)
