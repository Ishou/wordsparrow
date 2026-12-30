package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import assertk.assertions.matches
import com.bliss.game.api.LobbyUseCases
import com.bliss.game.api.PresencePosition
import com.bliss.game.api.SessionManager
import com.bliss.game.api.SystemClock
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.testRaces
import com.bliss.game.application.auth.IdentityUnavailableException
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.PresenceBroadcaster
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.JoinLobbyUseCase
import com.bliss.game.application.usecases.LeaveLobbyUseCase
import com.bliss.game.application.usecases.PresenceAggregator
import com.bliss.game.application.usecases.RelinquishOwnershipUseCase
import com.bliss.game.application.usecases.RematchUseCase
import com.bliss.game.application.usecases.RenameSelfUseCase
import com.bliss.game.application.usecases.ReturnToSalonUseCase
import com.bliss.game.application.usecases.RotateLobbyCodeUseCase
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.application.usecases.SetGridConfigUseCase
import com.bliss.game.application.usecases.StartGameUseCase
import com.bliss.game.application.usecases.UpdateCellUseCase
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.BlockCell
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.GameClue
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemoryLobbyWriteCoordinator
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import com.bliss.game.infrastructure.PuzzleProviderException
import io.ktor.client.HttpClient
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.client.request.header
import io.ktor.http.HttpHeaders
import io.ktor.server.application.install
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import io.ktor.websocket.send
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.jupiter.api.Test
import java.io.IOException
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import io.ktor.server.websocket.WebSockets as ServerWebSockets

/**
 * End-to-end tests for `/v1/lobbies/{lobbyId}/ws`. Drives the route with the
 * Ktor `testApplication` HTTP+WS test client and asserts frame shapes.
 */
class LobbyWebSocketRouteTest {
    private val sessionA = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
    private val sessionB = "0190e3b2-1c45-7d2e-9a3f-b0c1d2e3f4a5"
    private val pseudoA = "Alice"
    private val pseudoB = "Bob"

    @Test
    fun `connecting sends a lobbyState snapshot first`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                val text = receiveText()
                assertThat(text).contains("\"type\":\"lobbyState\"")
                assertThat(text).contains("\"ownerSessionId\":\"$sessionA\"")
            }
        }

    @Test
    fun `a sessionId in the socket URL does not identify the caller`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws?sessionId=$sessionA") {
                receiveText()
                sendText("""{"type":"rotateCode"}""")
                assertThat(receiveText()).contains("\"status\":409")
            }
        }

    @Test
    fun `the owner session without the owner account cannot enter without the code`() =
        runWith { harness ->
            val lobbyId = harness.seedLobbyOwnedBy(UserId("11111111-1111-1111-1111-111111111111"))
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText()
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"Mallory"}""")
                assertThat(receiveText()).contains("https://bliss.example/errors/wrong-code")
            }
        }

    @Test
    fun `the owner session without the owner account gets no owner command, even with the code`() =
        runWith { harness ->
            val lobbyId = harness.seedLobbyOwnedBy(UserId("11111111-1111-1111-1111-111111111111"))
            val code = harness.codeFor(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText()
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"Mallory","code":"$code"}""")
                val commands =
                    listOf(
                        """{"type":"rotateCode"}""",
                        """{"type":"setGridConfig","width":7,"height":7}""",
                        """{"type":"startGame"}""",
                        """{"type":"rematch"}""",
                        """{"type":"returnToSalon"}""",
                    )
                for (command in commands) {
                    sendText(command)
                    var reply = receiveText()
                    while (!reply.contains("\"type\":\"error\"")) reply = receiveText()
                    assertThat(reply).contains("not-owner")
                }
                sendText("""{"type":"leaveLobby"}""")
                drainUntil("playerLeft")
            }
            val lobby = harness.repo.findById(lobbyId)!!
            assertThat(lobby.isOwnerless()).isFalse()
            assertThat(lobby.code.value).isEqualTo(code)
        }

    // ADR-0027 — code-gate. New joiners must present `code`; reconnects
    // (sessionId already a member) bypass the check.

    @Test
    fun `joinLobby new joiner without code returns wrong-code error frame`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText() // initial snapshot
                sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB"}""")
                val text = receiveText()
                assertThat(text).contains("\"type\":\"error\"")
                assertThat(text).contains("\"errorType\":\"https://bliss.example/errors/wrong-code\"")
                assertThat(text).contains("\"status\":403")
            }
        }

    @Test
    fun `joinLobby new joiner with mismatched code returns wrong-code error frame`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText()
                // Pattern-valid but not the lobby's actual code.
                sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"WRONG2"}""")
                val text = receiveText()
                assertThat(text).contains("\"errorType\":\"https://bliss.example/errors/wrong-code\"")
            }
        }

    // ADR-0029 — owner rotates the join code in place. Non-owner rejection
    // + old-code-after-rotation invalidation live at the use-case layer;
    // re-asserting them over a multi-socket dance here would only test
    // the wire glue.
    @Test
    fun `rotateCode from the owner sends the new code to the seated players`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val oldCode = harness.codeFor(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                assertThat(receiveText()).doesNotContain("\"code\"")
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                assertThat(receiveUntil("lobbyState")).contains("\"code\":\"$oldCode\"")
                sendText("""{"type":"rotateCode"}""")
                // Drain until a lobbyState frame whose `code` differs lands.
                val rotated =
                    withTimeout(5_000) {
                        var seen: String? = null
                        while (seen == null) {
                            val text = receiveText()
                            if (text.contains("\"type\":\"lobbyState\"") && !text.contains("\"code\":\"$oldCode\"")) seen = text
                        }
                        seen
                    }
                val newCode = Regex("\"code\":\"([A-HJKM-NP-Z2-9]{6})\"").find(rotated)?.groupValues?.get(1)
                assertThat(newCode).isNotNull()
                assertThat(newCode!!).isNotEqualTo(oldCode)
            }
        }

    @Test
    fun `whoever comes in with the code receives it, to pass on, and comes back without it`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            // A started game keeps the seat of whoever closes the page.
            harness.startGame(lobbyId)
            for (given in listOf(""","code":"$code"""", "")) {
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    assertThat(receiveText()).doesNotContain("\"code\"")
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB"$given}""")
                    assertThat(receiveUntil("lobbyState")).contains("\"code\":\"$code\"")
                }
            }
        }

    @Test
    fun `joinLobby reconnect omits code and is accepted (bypass)`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            // sessionA is the lobby owner — already a member — so reconnect
            // bypasses the code check by construction even with no code at all.
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText()
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                // No error frame should appear; absence is the assertion.
                // We probe one read with a tight timeout — if it surfaces an
                // error frame we fail; if it times out (idle reconnect, no
                // broadcast since sessionA was already there) we pass.
                val timed = withTimeoutOrNull(200) { receiveText() }
                if (timed != null) {
                    assertThat(timed).doesNotContain("\"type\":\"error\"")
                }
            }
            // Reference `code` so the import / variable stays meaningful for
            // future regression edits even though this test deliberately
            // omits it from the wire frame.
            assertThat(code).matches(Regex("^[A-HJKM-NP-Z2-9]{6}$"))
        }

    // ADR-0066 (b): the connect-time verified cookie userId reaches joinLobby, not the client frame.
    @Test
    fun `authed owner rejoins cross-device without code via the connect-time verified cookie`() =
        testApplication {
            val clock: Clock = SystemClock
            val repo = InMemoryLobbyRepository()
            val ownerUser = UserId("11111111-1111-1111-1111-111111111111")
            val createLobby = CreateLobbyUseCase(repo, clock)
            val useCases =
                LobbyUseCases(
                    createLobby = createLobby,
                    joinLobby = JoinLobbyUseCase(repo, clock),
                    renameSelf = RenameSelfUseCase(repo, clock),
                    setGridConfig = SetGridConfigUseCase(repo, clock),
                    startGame = StartGameUseCase(repo, NullPuzzleProvider, clock),
                    updateCell = UpdateCellUseCase(repo, clock, NullWordValidator),
                    leaveLobby = LeaveLobbyUseCase(repo, clock),
                    rotateCode = RotateLobbyCodeUseCase(repo, clock),
                    relinquishOwnership = RelinquishOwnershipUseCase(repo, clock),
                    rematch = RematchUseCase(repo, NullPuzzleProvider, clock),
                    returnToSalon = ReturnToSalonUseCase(repo, clock),
                )
            val sessionManager = SessionManager()
            val backgroundJob = SupervisorJob()
            application {
                install(ServerWebSockets)
                routing {
                    lobbyWebSocketRoute(
                        sessionManager,
                        useCases,
                        repo,
                        SessionSecrets(InMemorySessionSecretRepository()),
                        testRaces(repo, sessionManager),
                        InMemoryLobbyWriteCoordinator(),
                        backgroundScope = CoroutineScope(backgroundJob + Dispatchers.Default),
                        reconnectGrace = Duration.ZERO,
                        cookieVerifier = FixedCookieVerifier("owner-cookie", ownerUser),
                    )
                }
            }
            val client = createClient { install(WebSockets) }
            try {
                val lobbyId = createLobby(SessionId(sessionA), Pseudonym(pseudoA), ownerUserId = ownerUser).value.id
                val newDevice = "0190e3c9-9f88-7a11-8b22-c3d4e5f60718"
                client.webSocket(
                    "/v1/lobbies/${lobbyId.value}/ws",
                    request = { header(HttpHeaders.Cookie, "${CookieNames.SESSION}=owner-cookie") },
                ) {
                    receiveText()
                    // New device, no code — only the verified cookie identifies the owner.
                    sendText("""{"type":"joinLobby","sessionId":"$newDevice","pseudonym":"$pseudoA"}""")
                    // ADR-0066 (e): the rejoin is idempotent (same account) so it emits no playerJoined; the joiner-snapshot is the success signal.
                    drainUntil("lobbyState")
                    // Assert before close: reconnectGrace = ZERO races a post-close assertion against the async leave-on-disconnect.
                    assertThat(repo.findById(lobbyId)?.ownerSessionId).isEqualTo(SessionId(newDevice))
                }
            } finally {
                backgroundJob.cancel()
            }
        }

    @Test
    fun `an account nobody can verify is asked to come back, not taken for a stranger`() =
        runWith { harness ->
            val lobbyId = harness.seedLobbyOwnedBy(UserId("11111111-1111-1111-1111-111111111111"))
            val refused =
                runCatching {
                    harness.client.webSocket(
                        "/v1/lobbies/${lobbyId.value}/ws",
                        { header("Cookie", "__Secure-ws_session=$UNVERIFIABLE") },
                    ) {}
                }
            assertThat(refused.isFailure).isEqualTo(true)
            assertThat(harness.sessionManager.connectedCount(lobbyId)).isEqualTo(0)
            assertThat(
                harness.repo
                    .findById(lobbyId)!!
                    .players.size,
            ).isEqualTo(1)
        }

    // ADR-0066 (b) 2026-07-14 amendment: an authed socket seats under the verified account name (FixedCookieVerifier -> "Alice"), never the guest pseudonym in the join frame.
    @Test
    fun `authed join seats the verified account pseudonym, not the client join frame`() =
        testApplication {
            val clock: Clock = SystemClock
            val repo = InMemoryLobbyRepository()
            val ownerUser = UserId("11111111-1111-1111-1111-111111111111")
            val createLobby = CreateLobbyUseCase(repo, clock)
            val useCases =
                LobbyUseCases(
                    createLobby = createLobby,
                    joinLobby = JoinLobbyUseCase(repo, clock),
                    renameSelf = RenameSelfUseCase(repo, clock),
                    setGridConfig = SetGridConfigUseCase(repo, clock),
                    startGame = StartGameUseCase(repo, NullPuzzleProvider, clock),
                    updateCell = UpdateCellUseCase(repo, clock, NullWordValidator),
                    leaveLobby = LeaveLobbyUseCase(repo, clock),
                    rotateCode = RotateLobbyCodeUseCase(repo, clock),
                    relinquishOwnership = RelinquishOwnershipUseCase(repo, clock),
                    rematch = RematchUseCase(repo, NullPuzzleProvider, clock),
                    returnToSalon = ReturnToSalonUseCase(repo, clock),
                )
            val sessionManager = SessionManager()
            val backgroundJob = SupervisorJob()
            application {
                install(ServerWebSockets)
                routing {
                    lobbyWebSocketRoute(
                        sessionManager,
                        useCases,
                        repo,
                        SessionSecrets(InMemorySessionSecretRepository()),
                        testRaces(repo, sessionManager),
                        InMemoryLobbyWriteCoordinator(),
                        backgroundScope = CoroutineScope(backgroundJob + Dispatchers.Default),
                        reconnectGrace = Duration.ZERO,
                        cookieVerifier = FixedCookieVerifier("owner-cookie", ownerUser),
                    )
                }
            }
            val client = createClient { install(WebSockets) }
            try {
                val lobbyId = createLobby(SessionId(sessionA), Pseudonym(pseudoA), ownerUserId = ownerUser).value.id
                val newDevice = "0190e3c9-9f88-7a11-8b22-c3d4e5f60719"
                client.webSocket(
                    "/v1/lobbies/${lobbyId.value}/ws",
                    request = { header(HttpHeaders.Cookie, "${CookieNames.SESSION}=owner-cookie") },
                ) {
                    receiveText()
                    // Guest animal-name in the frame; the verified cookie resolves to "Alice".
                    sendText("""{"type":"joinLobby","sessionId":"$newDevice","pseudonym":"Renard 777"}""")
                    // ADR-0066 (e): the owner's second device is idempotent (no playerJoined); the joiner-snapshot acks it.
                    drainUntil("lobbyState")
                    // Assert before close (reconnectGrace = ZERO race, see the test above); single seat keeps the verified "Alice" name, guest frame ignored.
                    val after = repo.findById(lobbyId)!!
                    assertThat(
                        after.players.values
                            .single()
                            .pseudonym,
                    ).isEqualTo(Pseudonym("Alice"))
                }
            } finally {
                backgroundJob.cancel()
            }
        }

    @Test
    fun `cellUpdate from one client is broadcast to both`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)

            val aReady = CompletableDeferred<Unit>()
            val bReady = CompletableDeferred<Unit>()
            val aSawCell = CompletableDeferred<String>()
            val bSawCell = CompletableDeferred<String>()

            coroutineScope {
                val aJob =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            aReady.complete(Unit)
                            // Drain until we see a cellUpdated frame.
                            while (!aSawCell.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"cellUpdated\"")) aSawCell.complete(text)
                            }
                        }
                    }
                val bJob =
                    async {
                        aReady.await()
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            bReady.complete(Unit)
                            // After the cellUpdate, both clients should observe cellUpdated.
                            sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                            while (!bSawCell.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"cellUpdated\"")) bSawCell.complete(text)
                            }
                        }
                    }

                bReady.await()
                val aText = withTimeout(5_000) { aSawCell.await() }
                val bText = withTimeout(5_000) { bSawCell.await() }
                assertThat(aText.contains("\"type\":\"cellUpdated\"")).isTrue()
                assertThat(bText.contains("\"type\":\"cellUpdated\"")).isTrue()
                assertThat(aText.contains(sessionB)).isTrue()
                assertThat(bText.contains(sessionB)).isTrue()
                aJob.cancel()
                bJob.cancel()
            }
        }

    @Test
    fun `cellUpdate with null letter is broadcast as explicit null to both clients`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)

            val aReady = CompletableDeferred<Unit>()
            val bReady = CompletableDeferred<Unit>()
            val aSawCell = CompletableDeferred<String>()
            val bSawCell = CompletableDeferred<String>()

            coroutineScope {
                val aJob =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            aReady.complete(Unit)
                            while (!aSawCell.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"cellUpdated\"")) aSawCell.complete(text)
                            }
                        }
                    }
                val bJob =
                    async {
                        aReady.await()
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            bReady.complete(Unit)
                            // Send a cell-clear (letter: null) — verifies explicitNulls=true is honoured.
                            sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":null}""")
                            while (!bSawCell.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"cellUpdated\"")) bSawCell.complete(text)
                            }
                        }
                    }

                bReady.await()
                val aText = withTimeout(5_000) { aSawCell.await() }
                val bText = withTimeout(5_000) { bSawCell.await() }
                assertThat(aText).contains("\"letter\":null")
                assertThat(bText).contains("\"letter\":null")
                aJob.cancel()
                bJob.cancel()
            }
        }

    @Test
    fun `late joiner receives a fresh snapshot reflecting the current grid config`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            // Owner sets a non-default grid config and waits to observe the
            // resulting snapshot rebroadcast.
            val ownerSawSnapshot = CompletableDeferred<Unit>()
            // Hold the owner socket open until the late joiner has read its
            // snapshot — otherwise the owner's disconnect would trigger the
            // reconnect-grace flow, drop sessionA from the lobby (the only
            // player), and delete the lobby before the late joiner connects.
            val lateJoinerDone = CompletableDeferred<Unit>()
            coroutineScope {
                val ownerJob =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            sendText("""{"type":"setGridConfig","width":9,"height":11}""")
                            while (!ownerSawSnapshot.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"width\":9") && text.contains("\"height\":11")) {
                                    ownerSawSnapshot.complete(Unit)
                                }
                            }
                            lateJoinerDone.await()
                        }
                    }
                ownerSawSnapshot.await()

                // Late joiner connects — initial snapshot must reflect 9x11.
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    val text = receiveText()
                    assertThat(text).contains("\"type\":\"lobbyState\"")
                    assertThat(text).contains("\"width\":9")
                    assertThat(text).contains("\"height\":11")
                }
                lateJoinerDone.complete(Unit)
                ownerJob.cancel()
            }
        }

    @Test
    fun `lobbyState snapshot carries entries typed before the reconnecting client opened its socket`() =
        runWith { harness ->
            // Reproduces the refresh-wipes-letters bug: player A types
            // a letter mid-game; player B (or A on a fresh socket)
            // connects and the FIRST frame they see is `lobbyState`,
            // which must already carry the entry — otherwise a refresh
            // re-renders the grid empty.
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)
            harness.typeLetter(lobbyId, SessionId(sessionA), Position(0, 3), Letter('P'))

            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                val text = receiveText()
                assertThat(text).contains("\"type\":\"lobbyState\"")
                assertThat(text).contains("\"entries\":[")
                assertThat(text).contains("\"row\":0")
                assertThat(text).contains("\"column\":3")
                assertThat(text).contains("\"letter\":\"P\"")
                assertThat(text).contains("\"sessionId\":\"$sessionA\"")
            }
        }

    @Test
    fun `invalid lobbyId is rejected before registration`() =
        runWith { harness ->
            harness.client.webSocket("/v1/lobbies/not-base58!/ws") {
                val text = receiveText()
                assertThat(text).contains("\"type\":\"error\"")
                assertThat(text).contains("\"errorType\"")
            }
        }

    @Test
    fun `renameSelf with over-length pseudonym sends an error frame to the sender only`() =
        // Regression for the silent-failure rename bug: the sender used to see
        // an unchanged pseudonym with no feedback because Pseudonym.of() threw
        // an IllegalArgumentException that propagated out of the incoming-frame
        // loop and closed the socket. The fix wraps the throw in a structured
        // 'invalid-pseudonym' error frame addressed to the sender; observers
        // receive nothing (the rename never happened), and the socket stays
        // open so the user can correct and retry without a reconnect.
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val observerJoined = CompletableDeferred<Unit>()
            val observerSawPlayerRenamed = CompletableDeferred<Unit>()
            val observerHoldOpen = CompletableDeferred<Unit>()
            // 33 chars - one over the 32-char Pseudonym.MAX_LENGTH cap.
            val tooLong = "a".repeat(33)
            coroutineScope {
                val observer =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            observerJoined.complete(Unit)
                            // Drain frames until the test releases us; if a stray
                            // playerRenamed for sessionB lands, fail the test.
                            while (!observerHoldOpen.isCompleted) {
                                val text =
                                    withTimeoutOrNull(200) { receiveText() } ?: continue
                                if (text.contains("\"type\":\"playerRenamed\"")) {
                                    observerSawPlayerRenamed.complete(Unit)
                                    return@webSocket
                                }
                            }
                        }
                    }
                observerJoined.await()

                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    sendText("""{"type":"renameSelf","newPseudonym":"$tooLong"}""")
                    // Read until the structured error frame addressed to the sender
                    // arrives. The previous behaviour was an unhandled exception
                    // server-side which closed the socket — the receive would
                    // throw with a cancelled-channel exception instead of yielding
                    // an error frame, hence the explicit timeout assertion below.
                    // Reaching this assertion at all proves the socket stayed open:
                    // a closed-from-server channel surfaces as a TimeoutCancellationException
                    // out of `receiveText`, which would fail the test before this point.
                    val errorText =
                        withTimeout(5_000) {
                            var seen: String? = null
                            while (seen == null) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"error\"") &&
                                    text.contains("invalid-pseudonym")
                                ) {
                                    seen = text
                                }
                            }
                            seen
                        }
                    assertThat(errorText).contains("\"type\":\"error\"")
                    assertThat(errorText).contains("invalid-pseudonym")
                    assertThat(errorText).contains("\"status\":400")
                }

                observerHoldOpen.complete(Unit)
                observer.await()
                if (observerSawPlayerRenamed.isCompleted) {
                    error("server broadcast playerRenamed for an over-length pseudonym")
                }
            }
        }

    @Test
    fun `disconnect emits a playerLeft frame to remaining members`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val ownerSawLeft = CompletableDeferred<String>()
            val ownerJoined = CompletableDeferred<Unit>()
            coroutineScope {
                val ownerJob =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            ownerJoined.complete(Unit)
                            while (!ownerSawLeft.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"playerLeft\"") && text.contains(sessionB)) {
                                    ownerSawLeft.complete(text)
                                }
                            }
                        }
                    }
                ownerJoined.await()
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    // Drop without leaveLobby — disconnect alone triggers the playerLeft broadcast
                    // once the reconnect-grace window elapses (zero in this test).
                }
                val text = withTimeout(5_000) { ownerSawLeft.await() }
                assertThat(text).contains("\"type\":\"playerLeft\"")
                assertThat(text).contains(sessionB)
                ownerJob.cancel()
            }
        }

    // ADR-0055/0098: a solo owner's explicit Quitter frame relinquishes and empties the lobby -> it is destroyed.
    @Test
    fun `leaveLobby frame by a solo owner destroys the lobby and broadcasts ownershipChanged`() =
        runWith { harness ->
            val ownerUser = UserId("11111111-1111-1111-1111-111111111111")
            val lobbyId = harness.seedLobbyOwnedBy(ownerUser)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws", request = {
                header(HttpHeaders.Cookie, "${CookieNames.SESSION}=owner-cookie")
            }) {
                receiveText() // initial snapshot
                // Owner reconnect (bypasses the code gate), then explicitly quits.
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                sendText("""{"type":"leaveLobby"}""")
                val frame =
                    withTimeout(5_000) {
                        var seen: String? = null
                        while (seen == null) {
                            val text = receiveText()
                            if (text.contains("\"type\":\"ownershipChanged\"")) seen = text
                        }
                        seen
                    }
                assertThat(frame).contains("\"newOwnerUserId\":null")
                assertThat(frame).contains("\"newOwnerSessionId\":null")
            }
            assertThat(harness.repo.findById(lobbyId)).isNull()
        }

    // ADR-0098 §2: a non-owner's explicit Quitter frame is a plain seat-drop, not a relinquish.
    @Test
    fun `non-owner leaveLobby frame drops the seat without relinquishing ownership`() =
        runWith { harness ->
            val ownerUser = UserId("11111111-1111-1111-1111-111111111111")
            val lobbyId = harness.seedLobbyOwnedBy(ownerUser)
            val code = harness.codeFor(lobbyId)
            val ownerSawCoPlayerLeft = CompletableDeferred<String>()
            val coPlayerJoined = CompletableDeferred<Unit>()
            coroutineScope {
                val ownerJob =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws", request = {
                            header(HttpHeaders.Cookie, "${CookieNames.SESSION}=owner-cookie")
                        }) {
                            receiveText() // snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            coPlayerJoined.complete(Unit)
                            while (!ownerSawCoPlayerLeft.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"playerLeft\"") && text.contains(sessionB)) {
                                    ownerSawCoPlayerLeft.complete(text)
                                }
                                assertThat(text).doesNotContain("\"type\":\"ownershipChanged\"")
                            }
                        }
                    }
                coPlayerJoined.await()
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    sendText("""{"type":"leaveLobby"}""")
                }
                withTimeout(5_000) { ownerSawCoPlayerLeft.await() }
                ownerJob.cancel()
            }
            val lobby = harness.repo.findById(lobbyId)
            assertThat(lobby).isNotNull()
            assertThat((lobby!!.seatBySession(SessionId(sessionB)) != null)).isFalse()
            assertThat(lobby.ownerUserId).isEqualTo(ownerUser)
            assertThat(lobby.isOwnerless()).isFalse()
        }

    // ADR-0098 §2: a disconnect (grace path) only drops presence and KEEPS owner_user_id -- it must never relinquish.
    @Test
    fun `owner disconnect keeps owner_user_id and does not relinquish ownership`() =
        runWith(reconnectGrace = 200.milliseconds) { harness ->
            val ownerUser = UserId("11111111-1111-1111-1111-111111111111")
            val lobbyId = harness.seedLobbyOwnedBy(ownerUser)
            val code = harness.codeFor(lobbyId)
            val coPlayerSawOwnerLeft = CompletableDeferred<Unit>()
            val coPlayerJoined = CompletableDeferred<Unit>()
            coroutineScope {
                // A co-player stays connected so the lobby survives the owner's departure.
                val coPlayer =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            coPlayerJoined.complete(Unit)
                            while (!coPlayerSawOwnerLeft.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"playerLeft\"") && text.contains(sessionA)) {
                                    coPlayerSawOwnerLeft.complete(Unit)
                                }
                            }
                        }
                    }
                coPlayerJoined.await()

                // Owner connects then drops WITHOUT a leaveLobby frame -- pure disconnect.
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws", request = {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=owner-cookie")
                }) {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                }
                withTimeout(5_000) { coPlayerSawOwnerLeft.await() }

                // Grace fired a presence-drop leaveLobby; owner_user_id must survive (ADR-0066/0098).
                val lobby = harness.repo.findById(lobbyId)
                assertThat(lobby).isNotNull()
                assertThat(lobby!!.ownerUserId).isEqualTo(ownerUser)
                assertThat(lobby.isOwnerless()).isFalse()
                coPlayer.cancel()
            }
        }

    @Test
    fun `joining twice with the same sessionId broadcasts playerJoined exactly once`() =
        runWith { harness ->
            // Same-browser multi-tab repro: tab 2 reuses the localStorage sessionId.
            // The use case is idempotent; the route must NOT re-broadcast a
            // playerJoined frame when the second tab opens, otherwise observer
            // clients would briefly see a duplicate row (then a stale playerLeft).
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val observerSawJoinForB = CompletableDeferred<Unit>()
            val secondJoinSettled = CompletableDeferred<Unit>()
            val observerJoined = CompletableDeferred<Unit>()
            val tab1HoldOpen = CompletableDeferred<Unit>()
            val joinedCount = AtomicInteger(0)
            coroutineScope {
                val observer =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            observerJoined.complete(Unit)
                            // Drain frames; count playerJoined for sessionB.
                            while (!secondJoinSettled.isCompleted ||
                                joinedCount.get() == 0
                            ) {
                                val text =
                                    withTimeoutOrNull(500) { receiveText() } ?: break
                                if (text.contains("\"type\":\"playerJoined\"") && text.contains(sessionB)) {
                                    val seen = joinedCount.incrementAndGet()
                                    if (seen == 1) observerSawJoinForB.complete(Unit)
                                }
                            }
                        }
                    }
                observerJoined.await()

                // Tab 1 for sessionB joins and holds the socket open. The drain
                // loop must keep consuming inbound frames so the channel doesn't
                // back-pressure the server, and must not exit until the test
                // explicitly releases it — otherwise tab 1's close would trigger
                // the reconnect-grace flow and remove sessionB before tab 2 opens.
                val tab1 =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            while (!tab1HoldOpen.isCompleted) {
                                withTimeoutOrNull(200) { receiveText() }
                            }
                        }
                    }
                observerSawJoinForB.await()

                // Tab 2 for the same sessionB opens and joins. Idempotent — the
                // route must observe the no-op outcome from JoinLobbyUseCase
                // and broadcast nothing.
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot — should already show sessionB present
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    // Give the server a moment to process and broadcast (or not).
                    delay(200)
                }
                secondJoinSettled.complete(Unit)
                withTimeout(2_000) { observer.await() }
                assertThat(joinedCount.get()).isEqualTo(1)
                tab1HoldOpen.complete(Unit)
                tab1.await()
            }
        }

    @Test
    fun `closing one of two same-session sockets does not broadcast playerLeft`() =
        // Multi-tab close: same-browser tabs share a sessionId via localStorage.
        // Closing one tab MUST NOT broadcast playerLeft — the player still has
        // another live socket and is still occupying the slot. This is the
        // "mobile saw 1 joueur, web saw 3 joueurs" desync from the field report.
        // Use a non-zero grace so the reconnect window has the opportunity to
        // fire if the eager short-circuit ever regresses.
        runWith(reconnectGrace = 500.milliseconds) { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val observerSawLeft = CompletableDeferred<Unit>()
            val observerJoined = CompletableDeferred<Unit>()
            val tab1Joined = CompletableDeferred<Unit>()
            val tab1HoldOpen = CompletableDeferred<Unit>()
            val tab2Done = CompletableDeferred<Unit>()
            coroutineScope {
                val observer =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            observerJoined.complete(Unit)
                            // Wait for tab 2's close + a slack window past the grace.
                            // If a stray playerLeft for sessionB lands, fail.
                            val deadline = System.currentTimeMillis() + 2_500
                            while (System.currentTimeMillis() < deadline) {
                                val text =
                                    withTimeoutOrNull(200) { receiveText() } ?: continue
                                if (text.contains("\"type\":\"playerLeft\"") && text.contains(sessionB)) {
                                    observerSawLeft.complete(Unit)
                                    return@webSocket
                                }
                            }
                        }
                    }
                observerJoined.await()

                // Tab 1 for sessionB joins and is held open by the test —
                // its drain must keep consuming inbound frames so the
                // close that triggers the bug is tab 2's, never tab 1's.
                val tab1 =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            tab1Joined.complete(Unit)
                            while (!tab1HoldOpen.isCompleted) {
                                withTimeoutOrNull(200) { receiveText() }
                            }
                        }
                    }
                tab1Joined.await()

                // Tab 2 for the same sessionB opens, joins, then closes.
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    // close on block exit
                }
                tab2Done.complete(Unit)

                // Drain the observer for the full window — if it surfaces a
                // stray playerLeft, fail.
                observer.await()
                if (observerSawLeft.isCompleted) {
                    error("server broadcast a playerLeft for sessionB while another tab is still connected")
                }
                tab1HoldOpen.complete(Unit)
                tab1.await()
            }
        }

    @Test
    fun `reconnecting within the grace window suppresses the playerLeft broadcast`() =
        // Refresh / brief network blip: the same sessionId reattaches before
        // the 30s window elapses. The pending leave must not fire — the slot
        // is held the whole time from the survivors' point of view.
        runWith(reconnectGrace = 800.milliseconds) { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val observerJoined = CompletableDeferred<Unit>()
            val firstJoined = CompletableDeferred<Unit>()
            val secondJoined = CompletableDeferred<Unit>()
            val observerSawLeft = CompletableDeferred<Unit>()
            coroutineScope {
                val observer =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            observerJoined.complete(Unit)
                            // Drain — fail fast if a playerLeft for sessionB ever lands.
                            while (true) {
                                val text =
                                    withTimeoutOrNull(800) { receiveText() } ?: continue
                                if (text.contains("\"type\":\"playerLeft\"") && text.contains(sessionB)) {
                                    observerSawLeft.complete(Unit)
                                    return@webSocket
                                }
                            }
                        }
                    }
                observerJoined.await()

                // Original socket: joins as sessionB, then drops immediately.
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    firstJoined.complete(Unit)
                }
                firstJoined.await()

                // Reconnect well inside the grace window with the same sessionId.
                val reconnectHoldOpen = CompletableDeferred<Unit>()
                val reconnect =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            secondJoined.complete(Unit)
                            while (!reconnectHoldOpen.isCompleted) {
                                withTimeoutOrNull(200) { receiveText() }
                            }
                        }
                    }
                secondJoined.await()
                // Wait past the grace window plus slack.
                delay(1_500)
                val leaked = withTimeoutOrNull(200) { observerSawLeft.await() }
                if (leaked != null) {
                    error("server broadcast playerLeft despite same-sessionId reconnect inside grace window")
                }
                reconnectHoldOpen.complete(Unit)
                reconnect.await()
                observer.cancel()
            }
        }

    @Test
    fun `joinLobby with another secret than the first one is refused`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val url = "/v1/lobbies/${lobbyId.value}/ws"

            fun join(secret: String?): String {
                val field = secret?.let { ""","sessionSecret":"$it"""" }.orEmpty()
                return """{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"$field}"""
            }
            harness.client.webSocket(url) {
                receiveText() // snapshot
                sendText(join("a".repeat(64)))
                assertThat(receiveUntil("playerJoined")).doesNotContain("aaaa")
            }
            for (secret in listOf("b".repeat(64), null)) {
                harness.client.webSocket(url) {
                    receiveText() // snapshot
                    sendText(join(secret))
                    assertThat(receiveUntil("error")).contains("errors/session-secret-mismatch")
                    sendText("""{"type":"leaveLobby"}""")
                    receiveUntil("error")
                }
            }
            harness.client.webSocket(url) {
                receiveText() // snapshot
                sendText(join("a".repeat(64)))
                receiveUntil("lobbyState")
            }
        }

    @Test
    fun `joinLobby refuses the reserved session id`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            for (proof in listOf("", ""","sessionSecret":"${"a".repeat(64)}"""")) {
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"${SessionId.ANON.value}","pseudonym":"$pseudoB","code":"$code"$proof}""")
                    assertThat(receiveUntil("error")).contains("errors/session-secret-mismatch")
                }
            }
        }

    // ADR-0055 amendment 2026-12-28: once the game has started, only an explicit leave frees a seat.
    @Test
    fun `disconnect from a started game keeps the seat and the game in the player's list`() =
        runWith(reconnectGrace = 100.milliseconds) { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val seen = CopyOnWriteArrayList<String>()
            coroutineScope {
                val host =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            while (true) seen += receiveText()
                        }
                    }
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    receiveUntil("playerJoined")
                    receiveUntil("lobbyState")
                    harness.startGame(lobbyId)
                }
                delay(600)

                assertThat(harness.repo.findById(lobbyId)!!.seatBySession(SessionId(sessionB))).isNotNull()
                assertThat(harness.repo.findBySessionId(SessionId(sessionB)).map { it.id }).isEqualTo(listOf(lobbyId))
                assertThat(seen.none { it.contains("\"type\":\"playerLeft\"") }).isTrue()

                // Coming back takes no code, tells the host, and names both as connected.
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB"}""")
                    val snapshot = withTimeout(5_000) { receiveUntil("lobbyState") }
                    assertThat(snapshot).contains("\"presence\":[")
                    val presence = snapshot.substringAfter("\"presence\":[")
                    assertThat(presence).contains(sessionA)
                    assertThat(presence).contains(sessionB)
                }
                withTimeout(5_000) {
                    while (seen.none { it.contains("\"type\":\"presenceUpdated\"") && it.contains(sessionB) }) delay(20)
                }
                host.cancel()
            }
        }

    @Test
    fun `disconnect with no reconnect inside the grace window broadcasts playerLeft`() =
        // Companion to the above: with no reconnect, the grace must fire and
        // the slot must be freed in the lobby aggregate (so a new joiner sees
        // the right snapshot).
        runWith(reconnectGrace = 200.milliseconds) { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            val observerSawLeft = CompletableDeferred<Unit>()
            val observerJoined = CompletableDeferred<Unit>()
            val firstJoined = CompletableDeferred<Unit>()
            coroutineScope {
                val observer =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            observerJoined.complete(Unit)
                            while (!observerSawLeft.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"playerLeft\"") && text.contains(sessionB)) {
                                    observerSawLeft.complete(Unit)
                                }
                            }
                        }
                    }
                observerJoined.await()

                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    drainUntil("playerJoined")
                    firstJoined.complete(Unit)
                }
                firstJoined.await()

                try {
                    withTimeout(5_000) { observerSawLeft.await() }
                } catch (cause: TimeoutCancellationException) {
                    error("expected playerLeft after grace, none arrived: ${cause.message}")
                }
                // After the leave fires, the lobby aggregate must no longer
                // contain sessionB — otherwise a fresh joiner would still see it.
                val lobby = harness.repo.findById(lobbyId)
                assertThat(lobby).isNotNull()
                assertThat((lobby!!.seatBySession(SessionId(sessionB)) != null)).isFalse()
                observer.cancel()
            }
        }

    @Test
    fun `cellFocus from one client broadcasts presenceUpdated to both`() =
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)

            val aReady = CompletableDeferred<Unit>()
            val bReady = CompletableDeferred<Unit>()
            val aSawPresence = CompletableDeferred<String>()
            val bSawPresence = CompletableDeferred<String>()

            coroutineScope {
                val aJob =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            aReady.complete(Unit)
                            while (!aSawPresence.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"presenceUpdated\"") && text.contains(sessionB)) aSawPresence.complete(text)
                            }
                        }
                    }
                val bJob =
                    async {
                        aReady.await()
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // initial snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                            bReady.complete(Unit)
                            sendText("""{"type":"cellFocus","row":1,"column":2,"direction":"down"}""")
                            while (!bSawPresence.isCompleted) {
                                val text = receiveText()
                                if (text.contains("\"type\":\"presenceUpdated\"") && text.contains(sessionB)) bSawPresence.complete(text)
                            }
                        }
                    }

                bReady.await()
                val aText = withTimeout(5_000) { aSawPresence.await() }
                val bText = withTimeout(5_000) { bSawPresence.await() }
                // Both clients (sender included — keeps the wire symmetric with cellUpdated)
                // see the broadcast carrying the sender's sessionId and the focused position.
                assertThat(aText).contains("\"sessionId\":\"$sessionB\"")
                assertThat(aText).contains("\"row\":1")
                assertThat(aText).contains("\"column\":2")
                assertThat(aText).contains("\"direction\":\"down\"")
                assertThat(bText).contains("\"sessionId\":\"$sessionB\"")
                aJob.cancel()
                bJob.cancel()
            }
        }

    @Test
    fun `cellFocus with all-null payload clears the cursor of a player who stays connected`() =
        // Sender publishes a focus, then publishes an "all null" frame (the
        // wire signal for "no cell focused"). The next snapshot delivered to
        // a fresh joiner must NOT carry the sender's cursor.
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)

            val ownerJoined = CompletableDeferred<Unit>()
            val ownerSawClear = CompletableDeferred<Unit>()
            val ownerHoldOpen = CompletableDeferred<Unit>()
            coroutineScope {
                val owner =
                    async {
                        harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                            receiveText() // snapshot
                            sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                            ownerJoined.complete(Unit)
                            // First focus -> a presenceUpdated with row=0,column=3.
                            sendText("""{"type":"cellFocus","row":0,"column":3,"direction":"across"}""")
                            // Second focus -> all-null payload signals "clear".
                            sendText("""{"type":"cellFocus","row":null,"column":null,"direction":null}""")
                            var seenFocus = false
                            while (!ownerSawClear.isCompleted) {
                                val text = receiveText()
                                if (!text.contains("\"type\":\"presenceUpdated\"")) continue
                                if (!seenFocus) {
                                    seenFocus = true
                                    continue
                                }
                                // Second presenceUpdated must carry row/column/direction = null.
                                if (text.contains("\"row\":null") &&
                                    text.contains("\"column\":null") &&
                                    text.contains("\"direction\":null")
                                ) {
                                    ownerSawClear.complete(Unit)
                                }
                            }
                            ownerHoldOpen.await()
                        }
                    }
                ownerJoined.await()
                withTimeout(5_000) { ownerSawClear.await() }

                assertThat(harness.sessionManager.getPresence(lobbyId)[sessionA]).isEqualTo(PresencePosition(null, null, null))

                ownerHoldOpen.complete(Unit)
                owner.await()
            }
        }

    @Test
    fun `lobbyState snapshot on connect carries current presence`() =
        // A reconnecting client must see peer cursors in its first frame —
        // otherwise the cursor overlay flickers blank until the next focus
        // event arrives.
        runWith { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)
            // Pre-populate presence as if another player had focused a cell
            // before this connection opens.
            harness.sessionManager.recordPresence(
                lobbyId,
                sessionB,
                PresencePosition(row = 2, column = 4, direction = "across"),
            )

            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                val text = receiveText()
                assertThat(text).contains("\"type\":\"lobbyState\"")
                assertThat(text).contains("\"presence\":[")
                assertThat(text).contains("\"sessionId\":\"$sessionB\"")
                assertThat(text).contains("\"row\":2")
                assertThat(text).contains("\"column\":4")
                assertThat(text).contains("\"direction\":\"across\"")
            }
        }

    // ---------- presence wiring tests ----------

    @Test
    fun `presence wiring - cellUpdate fires typing edge, cellFocus resets idle timer, disconnect fires connectionLost`() =
        runWithPresence { harness, presenceClock, broadcaster, aggregator ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.startGame(lobbyId)

            // Part 1: cellUpdate -> recordKeystroke -> Typing(true); no playerJoined on re-join, so cellUpdated is the sync point.
            coroutineScope {
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // initial snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                    sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                    drainUntil("cellUpdated") // confirms joinLobby + cellUpdate were processed
                    withTimeout(5_000) {
                        while (broadcaster
                                .eventsOfType<LobbyEvent.Typing>()
                                .none { it == LobbyEvent.Typing(SessionId(sessionA), typing = true) }
                        ) {
                            delay(50)
                        }
                    }
                    assertThat(broadcaster.eventsOfType<LobbyEvent.Typing>())
                        .contains(LobbyEvent.Typing(SessionId(sessionA), typing = true))

                    // Part 2: cellFocus -> recordFocus -> Idle(false); tick to drive idle state first.
                    presenceClock.advance(java.time.Duration.ofMillis(100))
                    aggregator.tickOnce()
                    broadcaster.clear()

                    sendText("""{"type":"cellFocus","row":0,"column":0,"direction":"across"}""")
                    drainUntil("presenceUpdated")
                    withTimeout(5_000) {
                        while (broadcaster
                                .eventsOfType<LobbyEvent.Idle>()
                                .none { it == LobbyEvent.Idle(SessionId(sessionA), idle = false) }
                        ) {
                            delay(50)
                        }
                    }
                    assertThat(broadcaster.eventsOfType<LobbyEvent.Idle>())
                        .contains(LobbyEvent.Idle(SessionId(sessionA), idle = false))
                    broadcaster.clear()
                }
            }

            // Part 3: close triggers recordDisconnect -> ConnectionLost; Part 1/2 events cleared above.
            broadcaster.clear()
            coroutineScope {
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    receiveText() // initial snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                    // cellFocus sync: presenceUpdated confirms session is bound before the finally fires.
                    sendText("""{"type":"cellFocus","row":0,"column":0,"direction":"across"}""")
                    drainUntil("presenceUpdated")
                    // Exit block - socket closes, finally fires recordDisconnect.
                }
                withTimeout(5_000) {
                    while (broadcaster.eventsOfType<LobbyEvent.ConnectionLost>().isEmpty()) {
                        delay(50)
                    }
                }
            }
            assertThat(broadcaster.eventsOfType<LobbyEvent.ConnectionLost>())
                .contains(LobbyEvent.ConnectionLost(SessionId(sessionA)))
        }

    @Test
    fun `a start or a rematch without a grid is refused, and the host may try again`() {
        var grid: GamePuzzle? = null
        runWith(fetch = { grid ?: throw PuzzleProviderException.UpstreamUnavailable(IOException()) }) { harness ->
            val lobbyId = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText() // initial snapshot
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                sendText("""{"type":"startGame"}""")
                assertThat(receiveUntil("error")).contains("\"status\":503")
                assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.WAITING)

                grid = SamplePuzzles.solvable()
                sendText("""{"type":"startGame"}""")
                drainUntil("gameStarted")
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
                grid = null
                sendText("""{"type":"rematch"}""")
                assertThat(receiveUntil("error")).contains("\"status\":503")
                assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.COMPLETED)
            }
        }
    }

    // ---------- a server being replaced ----------

    @Test
    fun `a server being replaced closes with 1012, loses no player and lets nobody in`() =
        runWithPresence { harness, _, broadcaster, _ ->
            val lobbyId = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                drainUntil("lobbyState")
                drainUntil("lobbyState")
                harness.sessionManager.leave()
                for (frame in incoming) Unit
                assertThat(closeReason.await()?.code).isEqualTo(CloseReason.Codes.SERVICE_RESTART.code)
            }
            assertThat(harness.sessionManager.connectedCount(lobbyId)).isEqualTo(0)
            assertThat(broadcaster.eventsOfType<LobbyEvent.ConnectionLost>()).isEmpty()
            assertThat(runCatching { harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {} }.isFailure).isEqualTo(true)
        }

    @Test
    fun `the letter being written when the server leaves is stored and its word judged`() =
        runWith(puzzle = SamplePuzzles.solvable(), wordIsRight = { Thread.sleep(300).let { true } }) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                drainUntil("cellUpdated")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                delay(100)
                harness.sessionManager.leave()
            }
            assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.COMPLETED)
        }

    @Test
    fun `a grace that ends while the server leaves takes no seat`() =
        runWith(reconnectGrace = 300.milliseconds) { harness ->
            val lobbyId = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                drainUntil("lobbyState")
                drainUntil("lobbyState")
            }
            withTimeout(5_000) { while (harness.sessionManager.connectedCount(lobbyId) > 0) delay(5) }
            harness.sessionManager.leave()
            delay(600)
            assertThat(
                harness.repo
                    .findById(lobbyId)
                    ?.players
                    ?.size,
            ).isEqualTo(1)
        }

    @Test
    fun `whoever comes over late from the former server shows the others what was written there meanwhile`() =
        runWith(reconnectGrace = 5.seconds) { harness ->
            val lobbyId = harness.seedLobby()
            val code = harness.codeFor(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                val alices = this
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"$code"}""")
                    alices.drainUntil("playerJoined")
                }
                harness.startGame(lobbyId)
                harness.typeLetter(lobbyId, SessionId(sessionB), Position(0, 3), Letter('Z'))
                harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB"}""")
                    withTimeout(5_000) { while (!alices.receiveText().let { "lobbyState" in it && "\"letter\":\"Z\"" in it }) Unit }
                }
            }
        }

    @Test
    fun `the end found by the former server is shown by the new one`() {
        var former: suspend () -> Unit = {}
        runWith(puzzle = SamplePuzzles.solvable(), wordIsRight = { runBlocking { former() }.let { true } }) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.store(lobbyId, locked = false)
            former = { harness.store(lobbyId, locked = true) }
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                withTimeout(5_000) { while ("\"state\":\"COMPLETED\"" !in receiveText()) Unit }
            }
        }
    }

    @Test
    fun `a letter sent again for a word the former server has found shows that word`() =
        runWith(puzzle = SamplePuzzles.solvable()) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                repeat(2) { drainUntil("lobbyState") }
                harness.store(lobbyId, locked = true, state = LobbyLifecycleState.IN_PROGRESS)
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("lobbyState")
            }
        }

    @Test
    fun `a letter refused because the former server ended the game shows that end`() =
        runWith(puzzle = SamplePuzzles.solvable()) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                repeat(2) { drainUntil("lobbyState") }
                harness.store(lobbyId, locked = true)
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("error")
                withTimeout(5_000) { while ("\"state\":\"COMPLETED\"" !in receiveText()) Unit }
            }
        }

    // ---------- words left unchecked ----------

    @Test
    fun `a grid left full by a server that went before it checked the last word is won on return`() {
        var grid = false
        runWith(puzzle = SamplePuzzles.solvable(), wordIsRight = { if (grid) true else error("grid is away") }) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.typeLetter(lobbyId, SessionId(sessionA), Position(0, 3), Letter('P'))
            harness.typeLetter(lobbyId, SessionId(sessionA), Position(0, 4), Letter('A'))
            assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.IN_PROGRESS)
            grid = true
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                drainUntil("wordLocked")
                drainUntil("gameSolved")
            }
        }
    }

    @Test
    fun `a last word that grid could not judge is checked again by itself, and the next game follows`() {
        val asked = AtomicInteger()
        runWith(
            rematchDelay = 100.milliseconds,
            puzzle = SamplePuzzles.solvable(),
            wordIsRight = { if (asked.incrementAndGet() > 2) true else error("grid is away") },
        ) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                joinWithProof()
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
                drainUntil("gameStarted")
            }
        }
    }

    // ---------- rematch auto-restart (ADR-0113) ----------

    private suspend fun DefaultClientWebSocketSession.joinWithProof() =
        sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA","sessionSecret":"${"ab".repeat(32)}"}""")

    @Test
    fun `an auto-restart without a grid leaves the other lobbies alone`() =
        othersOutlive(PuzzleProviderException.UpstreamUnavailable(IOException()))

    @Test
    fun `an auto-restart that fails in any other way leaves the other lobbies alone`() = othersOutlive(IllegalStateException())

    private fun othersOutlive(failure: Exception) {
        var grid: GamePuzzle? = SamplePuzzles.solvable()
        runWith(
            rematchDelay = 200.milliseconds,
            fetch = { grid ?: throw failure },
            ownScope = false,
        ) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            grid = null
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText() // initial snapshot
                joinWithProof()
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
                delay(600)
            }

            val other = harness.seedLobby()
            harness.client.webSocket("/v1/lobbies/${other.value}/ws") {
                receiveText() // initial snapshot
                sendText("""{"type":"joinLobby","sessionId":"$sessionA","pseudonym":"$pseudoA"}""")
                harness.client.webSocket("/v1/lobbies/${other.value}/ws") {
                    receiveText() // initial snapshot
                    sendText("""{"type":"joinLobby","sessionId":"$sessionB","pseudonym":"$pseudoB","code":"${harness.codeFor(other)}"}""")
                    drainUntil("playerJoined")
                }
                drainUntil("playerLeft")
            }
        }
    }

    @Test
    fun `a solved co-op grid auto-restarts a fresh game after the delay`() =
        runWith(rematchDelay = 200.milliseconds, puzzle = SamplePuzzles.solvable()) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText() // initial snapshot
                joinWithProof()
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
                // The server-driven timer restarts the same room; a gameStarted frame lands after the delay.
                drainUntil("gameStarted")
                // Assert while the socket is open — closing it triggers grace=0 disconnect cleanup that deletes the empty lobby, racing the read.
                assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.IN_PROGRESS)
            }
        }

    @Test
    fun `returnToSalon before the auto-restart fires suppresses the rematch`() =
        runWith(rematchDelay = 400.milliseconds, puzzle = SamplePuzzles.solvable()) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                receiveText() // initial snapshot
                joinWithProof()
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
                // Leaving COMPLETED before the timer fires makes the fire-time re-check a no-op.
                sendText("""{"type":"returnToSalon"}""")
                delay(900)
                val stray =
                    withTimeoutOrNull(200) {
                        var seen: String? = null
                        while (seen == null) {
                            val text = receiveText()
                            if (text.contains("\"type\":\"gameStarted\"")) seen = text
                        }
                        seen
                    }
                assertThat(stray).isNull()
                // Assert while the socket is open — closing it triggers grace=0 disconnect cleanup that deletes the empty lobby, racing the read.
                assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.WAITING)
            }
        }

    @Test
    fun `no game starts by itself once everybody has gone, and the host who comes back starts it`() =
        runWith(rematchDelay = 300.milliseconds, puzzle = SamplePuzzles.solvable()) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                joinWithProof()
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
            }
            delay(800)
            assertThat(harness.repo.findById(lobbyId)!!.state).isEqualTo(LobbyLifecycleState.COMPLETED)

            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                joinWithProof()
                sendText("""{"type":"rematch"}""")
                drainUntil("gameStarted")
            }
        }

    @Test
    fun `the next game starts for a host who went away and came back in time`() =
        runWith(rematchDelay = 1500.milliseconds, puzzle = SamplePuzzles.solvable()) { harness ->
            val lobbyId = harness.seedLobby()
            harness.startGame(lobbyId)
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                joinWithProof()
                sendText("""{"type":"cellUpdate","row":0,"column":3,"letter":"P"}""")
                sendText("""{"type":"cellUpdate","row":0,"column":4,"letter":"A"}""")
                drainUntil("gameSolved")
            }
            harness.client.webSocket("/v1/lobbies/${lobbyId.value}/ws") {
                joinWithProof()
                drainUntil("gameStarted")
            }
        }

    // ---------- harness ----------

    private class Harness(
        val client: HttpClient,
        private val createLobby: CreateLobbyUseCase,
        private val startGameUseCase: StartGameUseCase,
        private val updateCellUseCase: UpdateCellUseCase,
        val sessionManager: SessionManager,
        val repo: InMemoryLobbyRepository,
    ) {
        suspend fun seedLobby(): LobbyId {
            val outcome = createLobby(SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"), Pseudonym("Alice"))
            return outcome.value.id
        }

        /** Seeds a lobby whose owner seat carries [userId] so ownership (owner_user_id) can be asserted after leave/disconnect. */
        suspend fun seedLobbyOwnedBy(userId: UserId): LobbyId {
            val outcome = createLobby(SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"), Pseudonym("Alice"), ownerUserId = userId)
            return outcome.value.id
        }

        /** Looks up the canonical join code for a seeded lobby (ADR-0027). */
        suspend fun codeFor(lobbyId: LobbyId): String = checkNotNull(repo.findById(lobbyId)) { "lobby $lobbyId was not seeded" }.code.value

        suspend fun startGame(lobbyId: LobbyId) {
            val out = startGameUseCase(lobbyId, SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"))
            check(out is UseCaseOutcome.Success) { "startGame failed: $out" }
        }

        /** Stores the full grid of [SamplePuzzles.solvable] and tells nobody, as another server would. */
        suspend fun store(
            lobbyId: LobbyId,
            locked: Boolean,
            state: LobbyLifecycleState = if (locked) LobbyLifecycleState.COMPLETED else LobbyLifecycleState.IN_PROGRESS,
        ) {
            repo.mutate(lobbyId) { lobby ->
                val now = Instant.now()
                val player = lobby.players.values.first()
                val word = mapOf(Position(0, 3) to Letter('P'), Position(0, 4) to Letter('A'))
                val game =
                    lobby.game!!.copy(
                        entries = word.mapValues { CellEntry(player.sessionId, it.value, now) },
                        lockedPositions = if (locked) word.mapValues { player.playerId } else emptyMap(),
                        completedAt = now.takeIf { state == LobbyLifecycleState.COMPLETED },
                    )
                lobby.copy(state = state, game = game, lastActivityAt = now)
            }
        }

        suspend fun typeLetter(
            lobbyId: LobbyId,
            sessionId: SessionId,
            position: Position,
            letter: Letter,
        ) {
            val out = updateCellUseCase(lobbyId, sessionId, PlayerId(sessionId.value), position, letter)
            check(out is UseCaseOutcome.Success) { "updateCell failed: $out" }
        }
    }

    private fun runWith(
        reconnectGrace: Duration = Duration.ZERO,
        rematchDelay: Duration = REMATCH_AUTO_START_DELAY,
        puzzle: GamePuzzle = SamplePuzzles.tiny(),
        fetch: () -> GamePuzzle = { puzzle },
        ownScope: Boolean = true,
        wordIsRight: () -> Boolean = { true },
        block: suspend (Harness) -> Unit,
    ) = testApplication {
        val clock: Clock = SystemClock
        val repo = InMemoryLobbyRepository()
        val provider =
            object : PuzzleProvider {
                override suspend fun fetch(
                    width: Int,
                    height: Int,
                    ownerSessionId: SessionId,
                ): GamePuzzle = fetch()
            }
        val createLobby = CreateLobbyUseCase(repo, clock)
        val startGameUseCase = StartGameUseCase(repo, provider, clock)
        val validator =
            object : WordValidator {
                override suspend fun isWordCorrect(
                    puzzleId: UUID,
                    word: Map<Position, Letter>,
                ): Boolean = wordIsRight()
            }
        val updateCellUseCase = UpdateCellUseCase(repo, clock, validator)
        val useCases =
            LobbyUseCases(
                createLobby = createLobby,
                joinLobby = JoinLobbyUseCase(repo, clock),
                renameSelf = RenameSelfUseCase(repo, clock),
                setGridConfig = SetGridConfigUseCase(repo, clock),
                startGame = startGameUseCase,
                updateCell = updateCellUseCase,
                leaveLobby = LeaveLobbyUseCase(repo, clock),
                rotateCode = RotateLobbyCodeUseCase(repo, clock),
                relinquishOwnership = RelinquishOwnershipUseCase(repo, clock),
                rematch = RematchUseCase(repo, provider, clock),
                returnToSalon = ReturnToSalonUseCase(repo, clock),
            )
        val sessionManager = SessionManager()
        // Background scope for the reconnect-grace timer. SupervisorJob so a
        // failure in one grace coroutine does not cancel the others. Cancelled
        // at the end of the test via the harness's `tearDown` to avoid leaking
        // coroutines into the next test.
        val backgroundJob = SupervisorJob()
        val backgroundScope = CoroutineScope(backgroundJob + Dispatchers.Default)
        application {
            install(ServerWebSockets)
            routing {
                lobbyWebSocketRoute(
                    sessionManager,
                    useCases,
                    repo,
                    SessionSecrets(InMemorySessionSecretRepository()),
                    testRaces(repo, sessionManager),
                    InMemoryLobbyWriteCoordinator(),
                    backgroundScope = if (ownScope) backgroundScope else defaultBackgroundScope,
                    reconnectGrace = reconnectGrace,
                    rematchDelay = rematchDelay,
                    cookieVerifier = FixedCookieVerifier("owner-cookie", UserId("11111111-1111-1111-1111-111111111111")),
                    recheckPause = 20.milliseconds,
                )
            }
        }
        val client = createClient { install(WebSockets) }
        try {
            block(Harness(client, createLobby, startGameUseCase, updateCellUseCase, sessionManager, repo))
        } finally {
            backgroundJob.cancel()
        }
    }

    private fun runWithPresence(block: suspend (Harness, AdjustableClock, CapturingPresenceBroadcaster, PresenceAggregator) -> Unit) =
        testApplication {
            val clock: Clock = SystemClock
            val repo = InMemoryLobbyRepository()
            val puzzle = SamplePuzzles.tiny()
            val provider =
                object : PuzzleProvider {
                    override suspend fun fetch(
                        width: Int,
                        height: Int,
                        ownerSessionId: SessionId,
                    ): GamePuzzle = puzzle
                }
            val createLobby = CreateLobbyUseCase(repo, clock)
            val startGameUseCase = StartGameUseCase(repo, provider, clock)
            val updateCellUseCase = UpdateCellUseCase(repo, clock, NullWordValidator)
            val useCases =
                LobbyUseCases(
                    createLobby = createLobby,
                    joinLobby = JoinLobbyUseCase(repo, clock),
                    renameSelf = RenameSelfUseCase(repo, clock),
                    setGridConfig = SetGridConfigUseCase(repo, clock),
                    startGame = startGameUseCase,
                    updateCell = updateCellUseCase,
                    leaveLobby = LeaveLobbyUseCase(repo, clock),
                    rotateCode = RotateLobbyCodeUseCase(repo, clock),
                    relinquishOwnership = RelinquishOwnershipUseCase(repo, clock),
                    rematch = RematchUseCase(repo, provider, clock),
                    returnToSalon = ReturnToSalonUseCase(repo, clock),
                )
            val sessionManager = SessionManager()
            val presenceClock = AdjustableClock()
            val presenceBroadcaster = CapturingPresenceBroadcaster()
            // Short thresholds so tests can drive the aggregator into idle state without real-time waits.
            val presenceAggregator =
                PresenceAggregator(
                    clock = presenceClock,
                    broadcaster = presenceBroadcaster,
                    typingTrailingEdge = java.time.Duration.ofMillis(10),
                    idleThreshold = java.time.Duration.ofMillis(10),
                )
            val backgroundJob = SupervisorJob()
            val backgroundScope = CoroutineScope(backgroundJob + Dispatchers.Default)
            application {
                install(ServerWebSockets)
                routing {
                    lobbyWebSocketRoute(
                        sessionManager,
                        useCases,
                        repo,
                        SessionSecrets(InMemorySessionSecretRepository()),
                        testRaces(repo, sessionManager),
                        InMemoryLobbyWriteCoordinator(),
                        presenceAggregator = presenceAggregator,
                        backgroundScope = backgroundScope,
                        // 30s grace: keeps lobby alive across parts; cancelled by backgroundJob.cancel().
                        reconnectGrace = 30.seconds,
                    )
                }
            }
            val client = createClient { install(WebSockets) }
            try {
                block(
                    Harness(client, createLobby, startGameUseCase, updateCellUseCase, sessionManager, repo),
                    presenceClock,
                    presenceBroadcaster,
                    presenceAggregator,
                )
            } finally {
                backgroundJob.cancel()
            }
        }

    /**
     * Inert WordValidator for route tests that don't exercise word locking.
     * The puzzles used here carry no clues, so [UpdateCellUseCase] never
     * computes candidate words and never invokes the validator — but the
     * use case still needs an instance for construction.
     */
    private object NullWordValidator : com.bliss.game.application.ports.WordValidator {
        override suspend fun isWordCorrect(
            puzzleId: java.util.UUID,
            word: Map<com.bliss.game.domain.Position, com.bliss.game.domain.Letter>,
        ): Boolean = true
    }

    /** Inert puzzle provider — StartGameUseCase needs an instance for construction but is not exercised here. */
    private object NullPuzzleProvider : PuzzleProvider {
        override suspend fun fetch(
            width: Int,
            height: Int,
            ownerSessionId: SessionId,
        ): GamePuzzle = SamplePuzzles.tiny()
    }

    /** Returns [user] only for the exact [expectedCookie]; models identity-api whoami for one authed principal. */
    private class FixedCookieVerifier(
        private val expectedCookie: String,
        private val user: com.bliss.game.domain.UserId,
    ) : com.bliss.game.application.auth.CookieVerifier {
        private fun who(raw: String?): com.bliss.game.application.auth.WhoAmI? =
            if (raw == expectedCookie) {
                com.bliss.game.application.auth
                    .WhoAmI(user, Pseudonym("Alice"))
            } else {
                null
            }

        override suspend fun verify(rawCookieValue: String?): com.bliss.game.application.auth.WhoAmI? = who(rawCookieValue)

        override suspend fun verifyFresh(rawCookieValue: String?): com.bliss.game.application.auth.WhoAmI? = who(rawCookieValue)

        override suspend fun verifyOrThrow(rawCookieValue: String?): com.bliss.game.application.auth.WhoAmI? =
            if (rawCookieValue == UNVERIFIABLE) throw IdentityUnavailableException() else who(rawCookieValue)
    }

    private object SamplePuzzles {
        fun tiny(): GamePuzzle =
            GamePuzzle(
                id = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c"),
                title = "Petite grille",
                language = "fr",
                width = 5,
                height = 5,
                cells = emptyList(),
                clues = emptyList(),
                createdAt = Instant.parse("2026-01-01T00:00:00Z"),
            )

        // Two-cell across word "PA": completing both cells locks the word and solves the grid (ADR-0084).
        fun solvable(): GamePuzzle =
            tiny().copy(
                cells =
                    listOf(
                        BlockCell(Position(0, 0)),
                        LetterCell(Position(0, 3), Letter('P')),
                        LetterCell(Position(0, 4), Letter('A')),
                    ),
                clues =
                    listOf(
                        GameClue(
                            UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5aca"),
                            GameClueDirection.ACROSS,
                            Position(0, 3),
                            2,
                            "PA",
                        ),
                    ),
            )
    }
}

private class AdjustableClock(
    private var instant: Instant = Instant.parse("2026-01-01T00:00:00Z"),
) : Clock {
    override fun now(): Instant = instant

    fun advance(d: java.time.Duration) {
        instant = instant.plus(d)
    }
}

private class CapturingPresenceBroadcaster : PresenceBroadcaster {
    private val recorded = mutableListOf<Pair<LobbyId, LobbyEvent>>()

    override suspend fun broadcast(
        lobbyId: LobbyId,
        event: LobbyEvent,
    ) {
        synchronized(recorded) { recorded.add(lobbyId to event) }
    }

    fun events(): List<LobbyEvent> = synchronized(recorded) { recorded.map { it.second }.toList() }

    inline fun <reified T : LobbyEvent> eventsOfType(): List<T> = events().filterIsInstance<T>()

    fun clear() {
        synchronized(recorded) { recorded.clear() }
    }
}

private suspend fun DefaultClientWebSocketSession.receiveUntil(frameType: String): String {
    while (true) {
        val text = receiveText()
        if (text.contains("\"type\":\"$frameType\"")) return text
    }
}

private suspend fun DefaultClientWebSocketSession.drainUntil(frameType: String) {
    while (true) {
        val text = receiveText()
        if (text.contains("\"type\":\"$frameType\"")) return
    }
}

private suspend fun DefaultClientWebSocketSession.receiveText(): String =
    withTimeout(5_000) {
        var text: String? = null
        while (text == null) {
            val frame = incoming.receive()
            if (frame is Frame.Text) text = frame.readText()
        }
        text
    }

private suspend fun DefaultClientWebSocketSession.sendText(text: String) {
    send(text)
}

private const val UNVERIFIABLE = "identity-is-away"
