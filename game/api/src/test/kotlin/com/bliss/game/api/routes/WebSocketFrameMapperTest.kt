package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.game.api.REST_JSON
import com.bliss.game.api.SessionManager
import com.bliss.game.api.dto.GameSessionDto
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/**
 * Roundtrip tests for the domain -> WebSocket DTO mapping. The mapper
 * functions are `internal`; this file lives in the same package to call
 * them directly. Test names use ASCII hyphens (per the JVM-backend playbook
 * rule about non-ASCII chars in @Test names crashing CI).
 */
class WebSocketFrameMapperTest {
    private val ownerId = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b")
    private val ownerPseudonym = Pseudonym("Alice")
    private val joinedAt = Instant.parse("2026-05-02T15:30:00Z")
    private val startedAt = Instant.parse("2026-05-02T15:35:00Z")
    private val writtenAt1 = Instant.parse("2026-05-02T15:35:42Z")
    private val writtenAt2 = Instant.parse("2026-05-02T15:35:43Z")

    @Test
    fun `lobbyState snapshot serializes domain entries map into a sorted CellEntryDto array`() {
        // Insert entries in non-stable order so the test exercises the
        // mapper's sort: row 1 col 0 should land AFTER row 0 col 4.
        val entries =
            mapOf(
                Position(1, 0) to CellEntry(ownerId, Letter('Q'), writtenAt2),
                Position(0, 4) to CellEntry(ownerId, Letter('A'), writtenAt1),
                Position(0, 3) to CellEntry(ownerId, Letter('P'), writtenAt1),
            )
        val lobby = inProgressLobby(entries)

        val frame = lobby.toLobbyStateFrame()

        val game = frame.game
        assertThat(game).isNotNull()
        // Stable order = sort by (row, column). The domain map's iteration
        // order is undefined; the wire MUST be deterministic.
        val rowsCols = game!!.entries.map { it.row to it.column }
        assertThat(rowsCols).containsExactly(0 to 3, 0 to 4, 1 to 0)
        // Field roundtrip: every CellEntry property reaches the wire.
        val first = game.entries[0]
        assertThat(first.sessionId).isEqualTo(ownerId.value)
        assertThat(first.letter).isEqualTo("P")
        assertThat(first.writtenAt).isEqualTo(writtenAt1.toString())
    }

    @Test
    fun `lobbyState snapshot emits an empty entries array when no cells have been typed`() {
        // Important: the field is REQUIRED on the wire (asyncapi `required:
        // [puzzle, entries, startedAt, completedAt]`). Empty list, not absent.
        val lobby = inProgressLobby(emptyMap())

        val frame = lobby.toLobbyStateFrame()

        val game = frame.game
        assertThat(game).isNotNull()
        assertThat(game!!.entries).isEqualTo(emptyList<Any>())
    }

    @Test
    fun `LobbyEvent Typing maps to ServerToClientFrame Typing with the same boolean`() {
        val frame = LobbyEvent.Typing(ownerId, typing = true).toFrameOrNull()
        assertThat(frame).isNotNull()
        val typed = frame as ServerToClientFrame.Typing
        assertThat(typed.sessionId).isEqualTo(ownerId.value)
        assertThat(typed.typing).isEqualTo(true)
    }

    @Test
    fun `LobbyEvent Idle maps to ServerToClientFrame Idle with the same boolean`() {
        val frame = LobbyEvent.Idle(ownerId, idle = false).toFrameOrNull()
        assertThat(frame).isNotNull()
        val typed = frame as ServerToClientFrame.Idle
        assertThat(typed.sessionId).isEqualTo(ownerId.value)
        assertThat(typed.idle).isEqualTo(false)
    }

    @Test
    fun `LobbyEvent ConnectionLost maps to ServerToClientFrame ConnectionLost`() {
        val frame = LobbyEvent.ConnectionLost(ownerId).toFrameOrNull()
        assertThat(frame).isNotNull()
        assertThat((frame as ServerToClientFrame.ConnectionLost).sessionId).isEqualTo(ownerId.value)
    }

    @Test
    fun `LobbyEvent WordLocked sorts positions by row then column on the wire`() {
        // Cross-positions deliberately listed out of (row, column) order so the
        // mapper has to sort them — we want a stable wire shape regardless of
        // how the use case happens to enumerate the words.
        val event =
            LobbyEvent.WordLocked(
                positions = setOf(Position(2, 3), Position(0, 4), Position(0, 3), Position(1, 3)),
                lockedBy = PlayerId(ownerId.value),
                lockedAt = writtenAt2,
            )
        val frame = event.toFrameOrNull() as ServerToClientFrame.WordLocked
        assertThat(frame.positions.map { it.row to it.column })
            .containsExactly(0 to 3, 0 to 4, 1 to 3, 2 to 3)
        assertThat(frame.lockedBy).isEqualTo(ownerId.value)
        assertThat(frame.lockedAt).isEqualTo(writtenAt2.toString())
    }

    @Test
    fun `LobbyEvent WordRejected sorts positions by row then column on the wire`() {
        val event =
            LobbyEvent.WordRejected(
                positions = setOf(Position(2, 3), Position(0, 4), Position(0, 3), Position(1, 3)),
                rejectedAt = writtenAt2,
            )
        val frame = event.toFrameOrNull() as ServerToClientFrame.WordRejected
        assertThat(frame.positions.map { it.row to it.column })
            .containsExactly(0 to 3, 0 to 4, 1 to 3, 2 to 3)
        assertThat(frame.rejectedAt).isEqualTo(writtenAt2.toString())
    }

    @Test
    fun `lobbyState carries the code for a seated player, and has no such field otherwise`() {
        val lobby = inProgressLobby(emptyMap())
        val (seated, other) =
            listOf(true, false).map { seated ->
                Json.parseToJsonElement(
                    ROUTE_JSON.encodeToString(ServerToClientFrame.serializer(), lobby.toLobbyStateFrame(seated = seated)),
                ) as JsonObject
            }
        assertThat(seated.getValue("code").jsonPrimitive.content).isEqualTo(lobby.code.value)
        assertThat("code" in other).isFalse()
    }

    @Test
    fun `LobbyEvent CodeRotated maps to no dedicated frame (snapshot path)`() {
        // Wire mapping mirrors GridConfigChanged: route re-broadcasts a refreshed lobbyState.
        val frame = LobbyEvent.CodeRotated(LobbyCode.generate()).toFrameOrNull()
        assertThat(frame).isNull()
    }

    @Test
    fun `lobbyState snapshot serializes lockedPositions sorted by row then column with per-cell lockedBy`() {
        val other = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c")
        val locks =
            mapOf(
                Position(2, 0) to ownerId,
                Position(0, 1) to other,
                Position(0, 0) to ownerId,
            )
        val lobby = inProgressLobby(emptyMap(), lockedPositions = locks)

        val frame = lobby.toLobbyStateFrame()
        val game = frame.game
        assertThat(game).isNotNull()
        assertThat(game!!.lockedPositions.map { Triple(it.row, it.column, it.lockedBy) })
            .containsExactly(
                Triple(0, 0, ownerId.value),
                Triple(0, 1, other.value),
                Triple(2, 0, ownerId.value),
            )
    }

    @Test
    fun `lobbyState snapshot emits an empty lockedPositions array on a fresh session`() {
        // Required-on-the-wire field; empty list, never absent.
        val lobby = inProgressLobby(emptyMap())

        val frame = lobby.toLobbyStateFrame()
        val game = frame.game
        assertThat(game).isNotNull()
        assertThat(game!!.lockedPositions).isEqualTo(emptyList<Any>())
    }

    @Test
    fun `GameSessionDto JSON keeps defaulted lockedPositions and presence keys present`() {
        // Regression guard: encodeDefaults = true required or kotlinx-serialization drops defaulted fields (ADR-0003 §6).
        val lobby = inProgressLobby(emptyMap())
        val game = lobby.toLobbyStateFrame().game
        assertThat(game).isNotNull()

        val raw = SessionManager.DEFAULT_JSON.encodeToString(GameSessionDto.serializer(), game!!)
        val parsed = Json.parseToJsonElement(raw) as JsonObject

        assertThat(parsed.containsKey("lockedPositions")).isEqualTo(true)
        assertThat(parsed.containsKey("presence")).isEqualTo(true)
    }

    @Test
    fun `GameSessionDto REST JSON keeps defaulted lockedPositions and presence keys present`() {
        val lobby = inProgressLobby(emptyMap())
        val game = lobby.toLobbyStateFrame().game
        assertThat(game).isNotNull()

        val raw = REST_JSON.encodeToString(GameSessionDto.serializer(), game!!)
        val parsed = Json.parseToJsonElement(raw) as JsonObject

        assertThat(parsed.containsKey("lockedPositions")).isEqualTo(true)
        assertThat(parsed.containsKey("presence")).isEqualTo(true)
    }

    @Test
    fun `GameSessionDto ROUTE JSON keeps defaulted lockedPositions and presence keys present`() {
        val lobby = inProgressLobby(emptyMap())
        val game = lobby.toLobbyStateFrame().game
        assertThat(game).isNotNull()

        val raw = ROUTE_JSON.encodeToString(GameSessionDto.serializer(), game!!)
        val parsed = Json.parseToJsonElement(raw) as JsonObject

        assertThat(parsed.containsKey("lockedPositions")).isEqualTo(true)
        assertThat(parsed.containsKey("presence")).isEqualTo(true)
    }

    @Test
    fun `LobbyEvent CursorBumped maps direction enum to wire string`() {
        val acrossFrame =
            LobbyEvent
                .CursorBumped(
                    ownerId,
                    Position(2, 0),
                    GameClueDirection.ACROSS,
                ).toFrameOrNull()
        val downFrame =
            LobbyEvent
                .CursorBumped(
                    ownerId,
                    Position(0, 2),
                    GameClueDirection.DOWN,
                ).toFrameOrNull()

        assertThat(acrossFrame).isNotNull()
        val across = acrossFrame as ServerToClientFrame.CursorBumped
        assertThat(across.row).isEqualTo(2)
        assertThat(across.column).isEqualTo(0)
        assertThat(across.direction).isEqualTo("across")

        assertThat(downFrame).isNotNull()
        val down = downFrame as ServerToClientFrame.CursorBumped
        assertThat(down.row).isEqualTo(0)
        assertThat(down.column).isEqualTo(2)
        assertThat(down.direction).isEqualTo("down")
    }

    private fun inProgressLobby(
        entries: Map<Position, CellEntry>,
        lockedPositions: Map<Position, SessionId> = emptyMap(),
    ): Lobby =
        Lobby(
            id = LobbyId.generate(),
            ownerSessionId = ownerId,
            players = mapOf(Player(ownerId, ownerPseudonym, joinedAt).let { it.playerId to it }),
            state = LobbyLifecycleState.IN_PROGRESS,
            gridConfig = GridConfig(7, 7),
            game =
                GameSession(
                    puzzle = puzzle(),
                    entries = entries,
                    startedAt = startedAt,
                    completedAt = null,
                    lockedPositions = lockedPositions.mapValues { PlayerId(it.value.value) },
                ),
            lastActivityAt = startedAt,
            code = LobbyCode.generate(),
        )

    private fun puzzle(): GamePuzzle =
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
}
