package com.bliss.grid.api.dto

import kotlinx.serialization.Serializable

@Serializable
data class DailySolutionDto(
    val puzzleId: String,
    val date: String,
    val cells: List<RevealedCellDto>,
)
