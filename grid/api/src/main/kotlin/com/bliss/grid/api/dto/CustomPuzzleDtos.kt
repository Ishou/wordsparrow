package com.bliss.grid.api.dto

import kotlinx.serialization.Serializable

/** Wire shapes for custom solo grids (ADR-0128). */
@Serializable
data class CreateCustomPuzzleRequest(
    val width: Int,
    val height: Int,
    val confirmWords: Boolean,
)

@Serializable
data class CustomPuzzleSettingsDto(
    val confirmWords: Boolean,
)

@Serializable
data class ListCustomPuzzlesResponseDto(
    val items: List<CustomPuzzleSummaryDto>,
)

@Serializable
data class CustomPuzzleSummaryDto(
    val id: String,
    val width: Int,
    val height: Int,
    val confirmWords: Boolean,
    val totalLetterCells: Int,
    val createdAt: String,
)
