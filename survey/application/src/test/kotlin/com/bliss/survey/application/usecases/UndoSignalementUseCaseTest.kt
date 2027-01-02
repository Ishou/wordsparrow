package com.bliss.survey.application.usecases

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.survey.domain.model.PlayerReport
import com.bliss.survey.domain.model.ReportId
import com.bliss.survey.domain.model.ReportReason
import com.bliss.survey.domain.model.ReportStatus
import com.bliss.survey.domain.model.ReportSurface
import com.bliss.survey.domain.model.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class UndoSignalementUseCaseTest {
    private val triager = UserId(UUID.fromString("55555555-5555-7555-8555-555555555555"))

    private fun handled(id: String) =
        PlayerReport(
            id = ReportId(UUID.fromString(id)),
            wordText = "CHAT",
            clueText = "Animal qui miaule",
            reason = ReportReason.ERREUR_SENS,
            note = null,
            puzzleId = null,
            surface = ReportSurface.SOLO,
            reporterId = null,
            status = ReportStatus.ACTIONED,
            createdAt = Instant.parse("2026-07-11T08:00:00Z"),
            triagedAt = Instant.parse("2026-07-11T09:00:00Z"),
            triagedBy = triager,
        )

    @Test
    fun `reopens a handled report back to pending, clearing triage`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val id = ReportId(UUID.fromString("11111111-1111-7111-8111-111111111111"))
            reports.reports += handled("11111111-1111-7111-8111-111111111111")

            val result = UndoSignalementUseCase(reports).execute(id)

            assertThat(result).isInstanceOf(UndoSignalementResult.Reopened::class)
            val back = reports.findById(id)!!
            assertThat(back.status).isEqualTo(ReportStatus.PENDING)
            assertThat(back.triagedAt).isNull()
            assertThat(back.triagedBy).isNull()
        }

    @Test
    fun `an unknown report is NotFound and touches nothing`() =
        runTest {
            val result = UndoSignalementUseCase(InMemorySignalementRepository()).execute(ReportId(UUID.randomUUID()))

            assertThat(result).isInstanceOf(UndoSignalementResult.NotFound::class)
        }

    @Test
    fun `reopens every report settled by the same decision, and none settled by another`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val earlier = handled("44444444-4444-7444-8444-444444444444").copy(triagedAt = Instant.parse("2026-07-10T09:00:00Z"))
            val pending =
                listOf(
                    "11111111-1111-7111-8111-111111111111",
                    "22222222-2222-7222-8222-222222222222",
                    "33333333-3333-7333-8333-333333333333",
                ).map { handled(it).copy(status = ReportStatus.PENDING, triagedAt = null, triagedBy = null) }
            reports.reports += pending + earlier
            val decidedAt = Instant.parse("2026-07-11T10:00:00Z")
            DecideSignalementUseCase(reports).decide(pending.last().id, SignalementDecision.ACTION, triager, decidedAt)

            UndoSignalementUseCase(reports).execute(pending.first().id)

            assertThat(reports.listPending()).isEqualTo(pending)
            assertThat(reports.findById(earlier.id)).isEqualTo(earlier)
        }
}
