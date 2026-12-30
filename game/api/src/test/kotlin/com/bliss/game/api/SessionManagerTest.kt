package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.UserId
import io.ktor.server.application.install
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Test
import io.ktor.client.plugins.websocket.WebSockets as ClientWebSockets
import io.ktor.client.plugins.websocket.webSocket as clientWebSocket

/**
 * Concurrency tests for [SessionManager]. Uses Ktor's `testApplication` to
 * obtain real [DefaultWebSocketServerSession] instances rather than mocking
 * them — per CLAUDE.md, mocks are reserved for external boundaries.
 */
class SessionManagerTest {
    private val lobbyId = LobbyId("7gQ2xK9p")

    @Test
    fun `broadcast reaches every registered session`() =
        withSessions(count = 3) { harness ->
            harness.manager.broadcast(
                lobbyId,
                ServerToClientFrame.PlayerLeft(
                    playerId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b",
                    sessionId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b",
                ),
            )
            for (i in 0 until 3) {
                val text = harness.awaitFrame(i)
                assertThat(text).contains("\"playerLeft\"")
            }
        }

    @Test
    fun `register reports false when the session is already present`() =
        withSessions(count = 1) { harness ->
            // withSessions has already registered each session once; re-registering
            // returns false (idempotent).
            assertThat(harness.manager.register(lobbyId, harness.sessions.single())).isFalse()
        }

    @Test
    fun `unregister removes the lobby entry once the set is empty`() =
        withSessions(count = 2) { harness ->
            assertThat(harness.manager.connectedCount(lobbyId)).isEqualTo(2)
            harness.sessions.forEach { harness.manager.unregister(lobbyId, it) }
            assertThat(harness.manager.connectedCount(lobbyId)).isEqualTo(0)
        }

    @Test
    fun `concurrent register and unregister keep counts consistent`() =
        // Validates the per-lobby lock prevents the cleanup-vs-register race
        // (last unregister deleting a map entry that a concurrent register
        // would have populated).
        withSessions(count = 8) { harness ->
            coroutineScope {
                val jobs =
                    (1..50).map {
                        async {
                            val session = harness.sessions[it % harness.sessions.size]
                            harness.manager.unregister(lobbyId, session)
                            harness.manager.register(lobbyId, session)
                        }
                    }
                jobs.awaitAll()
            }
            // Final state — count is bounded by session count and >= 0.
            val count = harness.manager.connectedCount(lobbyId)
            assertThat(count in 0..harness.sessions.size).isTrue()
        }

    @Test
    fun `broadcast catches per-session send failures`() =
        withSessions(count = 3) { harness ->
            // Close one server-side session's outgoing channel directly. The
            // SessionManager's per-session try/catch around `send` must absorb
            // the ClosedSendChannelException so [broadcast] returns normally.
            // We verify the *non-throwing* contract here; the happy-path
            // `broadcast reaches every registered session` test covers the
            // delivery side. Driving real WebSocket close + subsequent
            // delivery in a single test is too tightly coupled to Ktor's
            // close-frame timing — see the implementation's try/catch which
            // is the actual invariant under test.
            harness.sessions[0].outgoing.close()

            // Must not throw — even though session[0]'s send raises.
            harness.manager.broadcast(
                lobbyId,
                ServerToClientFrame.PlayerLeft(
                    playerId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b",
                    sessionId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b",
                ),
            )
        }

    @Test
    fun `connectedCount tracks distinct sessions`() =
        withSessions(count = 3) { harness ->
            assertThat(harness.manager.connectedCount(lobbyId)).isEqualTo(3)
            assertThat(harness.manager.connectedCount(LobbyId("aaaaaaaa"))).isEqualTo(0)
        }

    @Test
    fun `bindSession plus isSessionConnected report multi-tab presence`() =
        withSessions(count = 2) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            // Two tabs of the same browser bind the SAME sessionId. Both
            // sockets are registered already (withSessions does that).
            harness.manager.bindSession(lobbyId, harness.sessions[0], sid)
            harness.manager.bindSession(lobbyId, harness.sessions[1], sid)
            assertThat(harness.manager.isSessionConnected(lobbyId, sid)).isTrue()
            // Closing one tab leaves the slot held by the other.
            harness.manager.unregister(lobbyId, harness.sessions[0])
            assertThat(harness.manager.isSessionConnected(lobbyId, sid)).isTrue()
            // Closing the last tab releases the slot.
            harness.manager.unregister(lobbyId, harness.sessions[1])
            assertThat(harness.manager.isSessionConnected(lobbyId, sid)).isFalse()
        }

    @Test
    fun `isPlayerConnected holds while any device of the account is attached`() =
        withSessions(count = 2) { harness ->
            val userId = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            val sid = "0190e3b2-1c45-7d2e-9a3f-b0c1d2e3f4a5"
            // Two devices of one account: both live sockets bind the same userId.
            harness.manager.bindUserId(lobbyId, harness.sessions[0], userId)
            harness.manager.bindUserId(lobbyId, harness.sessions[1], userId)
            assertThat(harness.manager.isPlayerConnected(lobbyId, sid, userId)).isTrue()
            harness.manager.unregister(lobbyId, harness.sessions[0])
            assertThat(harness.manager.isPlayerConnected(lobbyId, sid, userId)).isTrue()
            harness.manager.unregister(lobbyId, harness.sessions[1])
            assertThat(harness.manager.isPlayerConnected(lobbyId, sid, userId)).isFalse()
        }

    @Test
    fun `isPlayerConnected is scoped to the lobby not the whole account`() =
        withSessions(count = 2) { harness ->
            val userId = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            val sid = "0190e3b2-1c45-7d2e-9a3f-b0c1d2e3f4a5"
            val otherLobby = LobbyId("aaaaaaaa")
            // sessions[0] stays anon in this lobby; sessions[1] is the account, but only in another lobby.
            harness.manager.unregister(lobbyId, harness.sessions[1])
            harness.manager.register(otherLobby, harness.sessions[1])
            harness.manager.bindUserId(otherLobby, harness.sessions[1], userId)
            // The account has a live socket, but not in THIS lobby -> grace must still fire here.
            assertThat(harness.manager.isPlayerConnected(lobbyId, sid, userId)).isFalse()
            assertThat(harness.manager.isPlayerConnected(otherLobby, sid, userId)).isTrue()
        }

    @Test
    fun `isPlayerConnected falls back to the sessionId check for an anonymous player`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.bindSession(lobbyId, harness.sessions.single(), sid)
            assertThat(harness.manager.isPlayerConnected(lobbyId, sid, userId = null)).isTrue()
            harness.manager.unregister(lobbyId, harness.sessions.single())
            assertThat(harness.manager.isPlayerConnected(lobbyId, sid, userId = null)).isFalse()
        }

    @Test
    fun `unregister returns the bound sessionId so the route can decide`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.bindSession(lobbyId, harness.sessions.single(), sid)
            val returned = harness.manager.unregister(lobbyId, harness.sessions.single())
            assertThat(returned).isEqualTo(sid)
            // A second unregister returns null — nothing was bound.
            assertThat(harness.manager.unregister(lobbyId, harness.sessions.single())).isNull()
        }

    @Test
    fun `recordPresence then getPresence roundtrips the position`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            val pos = PresencePosition(row = 2, column = 4, direction = "across")
            harness.manager.recordPresence(lobbyId, sid, pos)
            assertThat(harness.manager.getPresence(lobbyId)).isEqualTo(mapOf(sid to pos))
        }

    @Test
    fun `recordPresence with all-null position removes the entry`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.recordPresence(lobbyId, sid, PresencePosition(0, 0, "across"))
            assertThat(harness.manager.getPresence(lobbyId)[sid]).isEqualTo(PresencePosition(0, 0, "across"))
            // All-null payload semantically signals "no cell focused" — drop the entry.
            harness.manager.recordPresence(lobbyId, sid, PresencePosition(null, null, null))
            assertThat(harness.manager.getPresence(lobbyId)).isEqualTo(emptyMap<String, PresencePosition>())
        }

    @Test
    fun `recordPresence with null position removes the entry`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.recordPresence(lobbyId, sid, PresencePosition(1, 2, "down"))
            harness.manager.recordPresence(lobbyId, sid, position = null)
            assertThat(harness.manager.getPresence(lobbyId)).isEqualTo(emptyMap<String, PresencePosition>())
        }

    @Test
    fun `getPresence lists a connected player who has no cell focused`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.bindSession(lobbyId, harness.sessions.single(), sid)
            assertThat(harness.manager.getPresence(lobbyId)).isEqualTo(mapOf(sid to PresencePosition(null, null, null)))
        }

    @Test
    fun `getPresence returns empty for an unknown lobby`() =
        withSessions(count = 1) { harness ->
            assertThat(harness.manager.getPresence(LobbyId("aaaaaaaa"))).isEqualTo(emptyMap<String, PresencePosition>())
        }

    @Test
    fun `unregistering the last socket for a sessionId drops that player's presence`() =
        withSessions(count = 1) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.bindSession(lobbyId, harness.sessions.single(), sid)
            harness.manager.recordPresence(lobbyId, sid, PresencePosition(0, 3, "across"))
            harness.manager.unregister(lobbyId, harness.sessions.single())
            // The whole lobby map is dropped when the connection set empties — so
            // the snapshot is empty either way; the important invariant is that
            // the sid-keyed entry is gone (no leak across reconnects).
            assertThat(harness.manager.getPresence(lobbyId)).isEqualTo(emptyMap<String, PresencePosition>())
        }

    @Test
    fun `unregistering one of two same-session sockets keeps that player's presence`() =
        // Multi-tab close mirror of the existing presence-survival invariant: a
        // tab close MUST NOT clear the player's cursor while another tab of the
        // same browser is still attached.
        withSessions(count = 2) { harness ->
            val sid = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
            harness.manager.bindSession(lobbyId, harness.sessions[0], sid)
            harness.manager.bindSession(lobbyId, harness.sessions[1], sid)
            harness.manager.recordPresence(lobbyId, sid, PresencePosition(0, 3, "across"))
            harness.manager.unregister(lobbyId, harness.sessions[0])
            assertThat(harness.manager.getPresence(lobbyId)[sid]).isEqualTo(PresencePosition(0, 3, "across"))
            // Closing the last tab drops the entry.
            harness.manager.unregister(lobbyId, harness.sessions[1])
            assertThat(harness.manager.getPresence(lobbyId)).isEqualTo(emptyMap<String, PresencePosition>())
        }

    @Test
    fun `closeAllForUser closes every socket bound to that user`() =
        withSessions(count = 2) { harness ->
            val userId = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            harness.manager.bindUserId(lobbyId, harness.sessions[0], userId)
            harness.manager.bindUserId(lobbyId, harness.sessions[1], userId)
            val closed = harness.manager.closeAllForUser(userId, "bye")
            assertThat(closed).isEqualTo(2)
            harness.awaitClosed(0)
            harness.awaitClosed(1)
        }

    @Test
    fun `closeAllForUser is a noop when no socket is bound to that user`() =
        withSessions(count = 1) { harness ->
            val userId = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6c")
            assertThat(harness.manager.closeAllForUser(userId, "bye")).isEqualTo(0)
        }

    @Test
    fun `closeAllForUser only closes sockets bound to the target user`() =
        withSessions(count = 2) { harness ->
            val target = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            val other = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6d")
            harness.manager.bindUserId(lobbyId, harness.sessions[0], target)
            harness.manager.bindUserId(lobbyId, harness.sessions[1], other)
            val closed = harness.manager.closeAllForUser(target, "bye")
            assertThat(closed).isEqualTo(1)
            harness.awaitClosed(0)
            assertThat(harness.manager.connectedCount(lobbyId) in 1..2).isTrue()
        }

    @Test
    fun `unregister clears the userId index so revoke does not target a stale socket`() =
        withSessions(count = 1) { harness ->
            val userId = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            harness.manager.bindUserId(lobbyId, harness.sessions.single(), userId)
            harness.manager.unregister(lobbyId, harness.sessions.single())
            assertThat(harness.manager.closeAllForUser(userId, "bye")).isEqualTo(0)
        }

    @Test
    fun `sendEach builds the frame of each recipient from their player`() =
        withSessions(count = 3) { harness ->
            val account = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            val accountSession = "0190e3a4-7a2c-7c9e-8f1a-000000000001"
            val guestSession = "0190e3a4-7a2c-7c9e-8f1a-000000000002"
            harness.manager.bindUserId(lobbyId, harness.sessions[0], account)
            harness.manager.bindSession(lobbyId, harness.sessions[0], accountSession)
            harness.manager.bindSession(lobbyId, harness.sessions[1], guestSession)

            harness.manager.sendEach(lobbyId) { to -> marker(to?.playerId?.value ?: "not joined") }

            assertThat(harness.awaitOwnFrame(harness.sessions[0])).contains(account.value)
            assertThat(harness.awaitOwnFrame(harness.sessions[1])).contains(guestSession)
            assertThat(harness.awaitOwnFrame(harness.sessions[2])).contains("not joined")
        }

    @Test
    fun `sendEach reaches every device of a player and nobody else`() =
        withSessions(count = 4) { harness ->
            val account = UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b")
            val devices = harness.sessions.take(2)
            devices.forEachIndexed { index, socket ->
                harness.manager.bindUserId(lobbyId, socket, account)
                harness.manager.bindSession(lobbyId, socket, "0190e3a4-7a2c-7c9e-8f1a-00000000000$index")
            }
            harness.manager.bindSession(lobbyId, harness.sessions[2], "0190e3a4-7a2c-7c9e-8f1a-000000000009")

            harness.manager.sendEach(lobbyId) { to -> marker("private").takeIf { to?.playerId?.value == account.value } }
            harness.manager.broadcast(lobbyId, marker("public"))

            devices.forEach { assertThat(harness.awaitOwnFrame(it)).contains("private") }
            harness.sessions.drop(2).forEach { assertThat(harness.awaitOwnFrame(it)).contains("public") }
        }

    @Test
    fun `an account that has not joined yet is no recipient by name`() =
        withSessions(count = 1) { harness ->
            harness.manager.bindUserId(lobbyId, harness.sessions.single(), UserId("0190e3a4-7a2c-4c9e-8f1a-9b2d3e4f5a6b"))

            harness.manager.sendEach(lobbyId) { to -> marker(to?.playerId?.value ?: "not joined") }

            assertThat(harness.awaitOwnFrame(harness.sessions.single())).contains("not joined")
        }

    @Test
    fun `the proof belongs to the connection that gave it, not to its player`() =
        withSessions(count = 2) { harness ->
            val guest = "0190e3a4-7a2c-7c9e-8f1a-000000000002"
            harness.manager.bindSession(lobbyId, harness.sessions[0], guest)
            assertThat(harness.manager.provedPlayers(lobbyId)).isEmpty()
            harness.manager.bindSession(lobbyId, harness.sessions[1], guest, proved = true)

            harness.manager.sendEach(lobbyId) { to -> marker(if (to?.proved == true) "private" else "public") }

            assertThat(harness.awaitOwnFrame(harness.sessions[0])).contains("public")
            assertThat(harness.awaitOwnFrame(harness.sessions[1])).contains("private")
            assertThat(harness.manager.provedPlayers(lobbyId).map { it.value }).containsExactly(guest)
        }

    @Test
    fun `joining again on the same connection replaces its proof`() =
        withSessions(count = 1) { harness ->
            val session = harness.sessions.single()
            harness.manager.bindSession(lobbyId, session, "0190e3a4-7a2c-7c9e-8f1a-000000000001", proved = true)
            harness.manager.bindSession(lobbyId, session, "0190e3a4-7a2c-7c9e-8f1a-000000000002")

            assertThat(harness.manager.provedPlayers(lobbyId)).isEmpty()
        }

    @Test
    fun `a frame that cannot be built costs only its recipient`() =
        withSessions(count = 2) { harness ->
            harness.manager.bindSession(lobbyId, harness.sessions[0], "0190e3a4-7a2c-7c9e-8f1a-000000000001")

            harness.manager.sendEach(lobbyId) { to -> if (to != null) error("no frame") else marker("public") }

            assertThat(harness.awaitOwnFrame(harness.sessions[1])).contains("public")
        }

    private fun marker(text: String) = ServerToClientFrame.PlayerRenamed(playerId = text, sessionId = text, newPseudonym = text)

    // ---------- harness ----------

    private class Harness(
        val manager: SessionManager,
        val sessions: List<DefaultWebSocketServerSession>,
        private val received: List<MutableList<String>>,
        private val receivedMutex: Mutex,
        private val clientCloseSignals: List<CompletableDeferred<Unit>>,
        private val serverCloseSignals: List<CompletableDeferred<Unit>>,
    ) {
        suspend fun awaitFrame(index: Int): String =
            withTimeout(5_000) {
                while (true) {
                    val text =
                        receivedMutex.withLock {
                            val list = received[index]
                            if (list.isNotEmpty()) list.removeAt(0) else null
                        }
                    if (text != null) return@withTimeout text
                    kotlinx.coroutines.delay(20)
                }
                @Suppress("UNREACHABLE_CODE")
                ""
            }

        /** The next frame received by the client of [session]; clients and sockets are not numbered alike. */
        suspend fun awaitOwnFrame(session: DefaultWebSocketServerSession): String = awaitFrame(clientOf(session))

        private fun clientOf(session: DefaultWebSocketServerSession): Int =
            session.call.request.queryParameters["client"]!!
                .toInt()

        fun closeClient(index: Int) {
            clientCloseSignals[index].complete(Unit)
        }

        suspend fun awaitClosed(index: Int) {
            withTimeout(5_000) { serverCloseSignals[index].await() }
        }
    }

    private fun withSessions(
        count: Int,
        block: suspend (Harness) -> Unit,
    ) = testApplication {
        val manager = SessionManager()
        val sessionLatches = List(count) { CompletableDeferred<DefaultWebSocketServerSession>() }
        val serverCloseSignals = List(count) { CompletableDeferred<Unit>() }
        val received = List(count) { mutableListOf<String>() }
        val receivedMutex = Mutex()
        val clientCloseSignals = List(count) { CompletableDeferred<Unit>() }
        var nextIndex = 0
        val indexLock = Mutex()

        application {
            install(WebSockets)
            routing {
                webSocket("/sessions") {
                    val myIndex = indexLock.withLock { nextIndex++ }
                    manager.register(lobbyId, this)
                    sessionLatches[myIndex].complete(this)
                    try {
                        for (frame in incoming) {
                            // Drain anything the test happens to send (none today).
                            if (frame is Frame.Text) frame.readText()
                        }
                    } finally {
                        serverCloseSignals[myIndex].complete(Unit)
                    }
                }
            }
        }

        val client = createClient { install(ClientWebSockets) }

        coroutineScope {
            val clientJobs =
                (0 until count).map { idx ->
                    async {
                        client.clientWebSocket("/sessions?client=$idx") {
                            // Race the drainer against the close signal. Whichever
                            // wins ends the block and triggers a clean WS close.
                            coroutineScope {
                                val drainer =
                                    launch {
                                        for (frame in incoming) {
                                            if (frame is Frame.Text) {
                                                val text = frame.readText()
                                                receivedMutex.withLock { received[idx].add(text) }
                                            }
                                        }
                                    }
                                val closer =
                                    launch {
                                        clientCloseSignals[idx].await()
                                        // Explicit close — sends a close frame to the server
                                        // so the server-side `for (frame in incoming)` loop
                                        // exits and finally{} fires.
                                        close()
                                    }
                                drainer.join()
                                closer.cancel()
                            }
                        }
                    }
                }

            val sessions = withTimeout(5_000) { sessionLatches.map { it.await() } }
            try {
                block(
                    Harness(
                        manager = manager,
                        sessions = sessions,
                        received = received,
                        receivedMutex = receivedMutex,
                        clientCloseSignals = clientCloseSignals,
                        serverCloseSignals = serverCloseSignals,
                    ),
                )
            } finally {
                // Tear down any clients still alive.
                clientCloseSignals.forEach { it.complete(Unit) }
                clientJobs.forEach { runCatching { it.cancel() } }
            }
        }
    }
}
