package com.bliss.grid.api.dto

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** Wire shapes for reporting and moderating player-made grids (ADR-0132 §4). */
@Serializable
data class ReportPuzzleRequest(
    val reason: PuzzleReportReasonDto,
)

@Serializable
enum class PuzzleReportReasonDto {
    @SerialName("insult")
    INSULT,

    @SerialName("private_person")
    PRIVATE_PERSON,

    @SerialName("sexual_or_violent")
    SEXUAL_OR_VIOLENT,

    @SerialName("other")
    OTHER,
}

@Serializable
data class PuzzleReportCountDto(
    val reason: PuzzleReportReasonDto,
    val count: Int,
)

@Serializable
data class ReportedPuzzleDto(
    val id: String,
    val authorName: String,
    val reports: List<PuzzleReportCountDto>,
    val lastReportedAt: String,
    val createdAt: String,
    val name: String? = null,
)

@Serializable
data class ListReportedPuzzlesResponseDto(
    val items: List<ReportedPuzzleDto>,
    val nextCursor: JsonElement,
)

@Serializable
data class ModeratedPuzzleDto(
    val id: String,
    val authorName: String,
    val entries: List<AuthorEntryDto>,
    val createdAt: String,
    val name: String? = null,
    val keptUntil: String? = null,
)

@Serializable
data class RemovedPuzzleDto(
    val id: String,
    val authorName: String,
    val removedAt: String,
    val keptUntil: String,
    val createdAt: String,
    val name: String? = null,
)

@Serializable
data class ListRemovedPuzzlesResponseDto(
    val items: List<RemovedPuzzleDto>,
    val nextCursor: JsonElement,
)
