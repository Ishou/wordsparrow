// Wire DTOs for the lobby REST surface. Pure: no domain imports, no Ktor.
// Field names mirror game/api/openapi.yaml verbatim (camelCase per ADR-0003 §6).
// Domain ↔ DTO translation lives in `mapper/LobbyResponseMapper.kt` so this
// file stays consumable by codegen tooling. The `dto package does not import
// domain types` Konsist rule (ApiArchitectureTest) enforces the boundary.
package com.bliss.game.api.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonClassDiscriminator

/** `Lobby` schema. `game` is required + nullable per ADR-0003 §6 (absence != null). */
@Serializable
data class LobbyResponseDto(
    val id: String,
    val ownerSessionId: String,
    val players: List<PlayerDto>,
    val state: String,
    val gridConfig: GridConfigDto,
    val game: GameSessionDto?,
    // True when owner_user_id is null: the lobby is claimable via POST .../ownership (ADR-0098 §2).
    val ownerless: Boolean,
    val mode: String,
    // Human-friendly join code. Non-null for every lobby created after
    // PR #262; nullable here because the OpenAPI schema hasn't promoted
    // `code` to `required` yet (phase 3). `explicitNulls = false` omits
    // the key when null.
    val code: String? = null,
)

@Serializable
data class PlayerDto(
    val playerId: String,
    val sessionId: String,
    val pseudonym: String,
    val joinedAt: String,
    val seat: Int,
)

@Serializable
data class GridConfigDto(
    val width: Int,
    val height: Int,
)

/**
 * `GameSession` schema. `completedAt` is required + nullable on the wire.
 * `entries` lists every cell typed so far (server-authoritative, sorted by
 * row then column) so a refreshing client rehydrates the grid state from
 * this snapshot instead of receiving an empty grid. Cleared cells are
 * absent from the list. `lockedPositions` mirrors the cumulative
 * server-locked cells (sorted by row then column for diff-friendly JSON);
 * defaults to empty so existing call sites stay source-compatible.
 * `presence` is the ephemeral cursor map for currently-connected players;
 * defaults to empty so existing call sites stay source-compatible.
 * Sorted by `sessionId` for deterministic JSON.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class GameSessionDto(
    val puzzle: GamePuzzleDto,
    val entries: List<CellEntryDto>,
    val lockedPositions: List<LockedCellDto> = emptyList(),
    val startedAt: String,
    val completedAt: String?,
    val presence: List<PresenceEntryDto> = emptyList(),
    @EncodeDefault(EncodeDefault.Mode.NEVER) val race: RaceDto? = null,
)

/** `Race` schema: no letter and no position (ADR-0133 §3). */
@Serializable
data class RaceDto(
    val standings: List<RaceStandingDto>,
    val nextStartAt: String?,
)

@Serializable
data class RaceStandingDto(
    val playerId: String,
    val pseudonym: String,
    val seat: Int,
    val percent: Int,
    val rank: Int?,
    val finishedAt: String?,
    val playing: Boolean,
    val gaveUp: Boolean,
)

/** `GamePuzzle` schema (mirrors `game/api/asyncapi.yaml`'s shape; keep in sync). */
@Serializable
data class GamePuzzleDto(
    val id: String,
    val title: String,
    val language: String,
    val width: Int,
    val height: Int,
    val cells: List<GameCellDto>,
    val clues: List<GameClueDto>,
    val createdAt: String,
)

/**
 * `GameCell` discriminated union (`kind` field). The 2-clue corner-cell idiom
 * is carried by [GameCellDto.Definition.clues] (1..2 entries) per PR #135.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("kind")
sealed interface GameCellDto {
    val position: GamePositionDto

    @Serializable
    @SerialName("letter")
    data class Letter(
        override val position: GamePositionDto,
        // Required + nullable on the wire: null = blank, A-Z = pre-filled.
        val letter: String?,
    ) : GameCellDto

    @Serializable
    @SerialName("definition")
    data class Definition(
        override val position: GamePositionDto,
        val clues: List<GameDefinitionClueDto>,
    ) : GameCellDto

    @Serializable
    @SerialName("block")
    data class Block(
        override val position: GamePositionDto,
    ) : GameCellDto
}

@Serializable
data class GameDefinitionClueDto(
    val id: String,
    val text: String,
    val arrow: String,
)

@Serializable
data class GamePositionDto(
    val row: Int,
    val column: Int,
)

/** `LockedCell` schema: a locked cell plus the session that first locked it (first-writer-wins, ADR-0086). */
@Serializable
data class LockedCellDto(
    val row: Int,
    val column: Int,
    val lockedBy: String,
)

@Serializable
data class GameClueDto(
    val id: String,
    val direction: String,
    val start: GamePositionDto,
    val length: Int,
    val text: String,
)

@Serializable
data class CreateLobbyRequestDto(
    val ownerSessionId: String,
    val ownerPseudonym: String,
)

/**
 * `DeleteSessionResponse` schema — counts returned by `DELETE /v1/sessions/{sessionId}`
 * for the three-rule RGPD cascade (ADR-0039). All zeros is a valid success.
 */
@Serializable
data class DeleteSessionResponseDto(
    val deletedLobbies: Int,
    val transferredLobbies: Int,
    val removedPlayerships: Int,
    val anonymisedEntries: Int,
)

/** `LobbySummary` schema — light-weight projection for "My games" (ADR-0039). */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class LobbySummaryDto(
    val id: String,
    val code: String,
    val state: String,
    val gridConfig: GridConfigDto,
    val playerCount: Int,
    val lastActivityAt: String,
    val progress: LobbyProgressDto,
    // True when owner_user_id is null: the lobby is claimable via POST .../ownership (ADR-0098 §2).
    val ownerless: Boolean,
    val title: String? = null,
    val players: List<LobbySummaryPlayerDto>,
    val owned: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val stillToFinish: Boolean? = null,
)

@Serializable
data class LobbySummaryPlayerDto(
    val pseudonym: String,
    val self: Boolean,
    val seat: Int,
)

@Serializable
data class LobbyProgressDto(
    val solvedCells: Int,
    val totalCells: Int,
)
