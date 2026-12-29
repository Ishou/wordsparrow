package com.bliss.grid.application.puzzle

import java.util.UUID

/** Generates and stores a grid owned by one player (ADR-0128). The caller has already checked the capability. */
class CreateCustomPuzzleUseCase(
    private val generator: LoadOrGeneratePuzzleUseCase,
    private val customPuzzles: CustomPuzzleRepository,
    private val writeCoordinator: HintWriteCoordinator,
    private val newId: () -> UUID,
    private val slots: GenerationSlots = GenerationSlots(),
) {
    /** [sessionStillValid] runs under the user lock, so a grid cannot appear after the account was erased. */
    suspend fun execute(
        ownerId: UUID,
        width: Int,
        height: Int,
        confirmWords: Boolean,
        sessionStillValid: suspend () -> Boolean,
    ): CreateCustomPuzzleOutcome =
        slots.withSlot(ownerId, refused = ::refusal) { build(ownerId, width, height, confirmWords, sessionStillValid) }

    private fun refusal(reason: GenerationSlots.Refusal): CreateCustomPuzzleOutcome =
        when (reason) {
            GenerationSlots.Refusal.ACCOUNT_BUSY -> CreateCustomPuzzleOutcome.AlreadyGenerating
            GenerationSlots.Refusal.SERVER_BUSY -> CreateCustomPuzzleOutcome.ServerBusy
        }

    private suspend fun build(
        ownerId: UUID,
        width: Int,
        height: Int,
        confirmWords: Boolean,
        sessionStillValid: suspend () -> Boolean,
    ): CreateCustomPuzzleOutcome {
        val stored =
            generator
                .generate(width, height, cooldownBucket = ownerId)
                ?.copy(title = TITLE)
                ?: return CreateCustomPuzzleOutcome.GenerationFailed
        val custom = CustomPuzzle(newId(), ownerId, confirmWords)
        return writeCoordinator.withUserLock(ownerId) { conn ->
            if (!sessionStillValid()) {
                CreateCustomPuzzleOutcome.SessionRevoked
            } else {
                customPuzzles.create(conn, custom, stored)
                CreateCustomPuzzleOutcome.Created(custom, stored)
            }
        }
    }

    private companion object {
        const val TITLE = "Grille sur mesure"
    }
}

sealed interface CreateCustomPuzzleOutcome {
    data class Created(
        val custom: CustomPuzzle,
        val stored: StoredPuzzle,
    ) : CreateCustomPuzzleOutcome

    data object AlreadyGenerating : CreateCustomPuzzleOutcome

    data object ServerBusy : CreateCustomPuzzleOutcome

    data object GenerationFailed : CreateCustomPuzzleOutcome

    data object SessionRevoked : CreateCustomPuzzleOutcome
}
