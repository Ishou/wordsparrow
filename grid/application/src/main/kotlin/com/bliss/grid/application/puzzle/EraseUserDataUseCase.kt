package com.bliss.grid.application.puzzle

import com.bliss.grid.domain.generation.ClueCooldownRepository
import java.util.UUID

/** Removes everything grid keeps under a player's id once their account is deleted; safe to run twice. */
class EraseUserDataUseCase(
    private val hintUsage: HintUsageRepository,
    private val verifyUsage: VerifyUsageRepository,
    private val customPuzzles: CustomPuzzleRepository,
    private val authoredPuzzles: AuthoredPuzzleRepository,
    private val clueCooldown: ClueCooldownRepository?,
) {
    /** Returns how many rows were removed. */
    fun execute(userId: UUID): Int =
        // First: it waits for the player's lock, so a creation already storing its grid finishes before the grids are erased.
        hintUsage.deleteByUser(userId) +
            verifyUsage.deleteByUser(userId) +
            customPuzzles.deleteByOwner(userId) +
            authoredPuzzles.deleteByOwner(userId) +
            (clueCooldown?.deleteBySession(userId) ?: 0)
}
