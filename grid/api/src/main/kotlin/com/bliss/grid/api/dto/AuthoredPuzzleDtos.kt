package com.bliss.grid.api.dto

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** Wire shapes for grids made from a player's own words (ADR-0132). */
@Serializable
data class CreateAuthoredPuzzleRequest(
    val entries: List<AuthorEntryDto>,
)

@Serializable
data class AuthoredEntryErrorDto(
    val reason: String,
    val entryIndex: Int? = null,
    val firstEntryIndex: Int? = null,
)

@Serializable
data class ListAuthoredPuzzlesResponseDto(
    val items: List<AuthoredPuzzleSummaryDto>,
    val nextCursor: JsonElement,
)

@Serializable
data class AuthoredPuzzleSummaryDto(
    val id: String,
    val width: Int,
    val height: Int,
    val totalLetterCells: Int,
    val entries: List<AuthorEntryDto>,
    val createdAt: String,
    val name: String? = null,
)

@Serializable
data class NameAuthoredPuzzleRequest(
    val name: String,
)

/** The name as stored; absent when the grid has none. */
@Serializable
data class AuthoredPuzzleNameDto(
    val name: String? = null,
)

/** A word and its clue as the author typed them. */
@Serializable
data class AuthorEntryDto(
    val word: String,
    val clue: String,
)
