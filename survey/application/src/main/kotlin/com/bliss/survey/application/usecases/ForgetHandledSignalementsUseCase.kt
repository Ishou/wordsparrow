package com.bliss.survey.application.usecases

import com.bliss.survey.application.ports.Clock
import com.bliss.survey.application.ports.SignalementRepository
import java.time.ZoneOffset

data class ForgottenSignalements(
    val notesErased: Int,
    val reportsDeleted: Int,
)

/** A handled report has no note, and is deleted one year after the decision (ADR-0103); a pending one is never touched. Idempotent. */
class ForgetHandledSignalementsUseCase(
    private val reports: SignalementRepository,
    private val clock: Clock,
) {
    suspend fun execute(): ForgottenSignalements {
        val cutoff =
            clock
                .now()
                .atZone(ZoneOffset.UTC)
                .minusYears(1)
                .toInstant()
        val deleted = reports.deleteHandledUntil(cutoff)
        return ForgottenSignalements(notesErased = reports.eraseHandledNotes(), reportsDeleted = deleted)
    }
}
