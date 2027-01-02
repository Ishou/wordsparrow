package com.bliss.survey.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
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

class DecideSignalementUseCaseTest {
    private val now = Instant.parse("2026-07-11T12:00:00Z")
    private val maintainer = UserId(UUID.fromString("99999999-9999-7999-8999-999999999999"))
    private val reportId = ReportId(UUID.fromString("11111111-1111-7111-8111-111111111111"))

    private fun seeded(): InMemorySignalementRepository {
        val reports = InMemorySignalementRepository()
        reports.reports +=
            PlayerReport(
                id = reportId,
                wordText = "CHAT",
                clueText = "Animal qui miaule",
                reason = ReportReason.ERREUR_SENS,
                note = null,
                puzzleId = null,
                surface = ReportSurface.SOLO,
                reporterId = null,
                status = ReportStatus.PENDING,
                createdAt = Instant.parse("2026-07-11T09:00:00Z"),
            )
        return reports
    }

    @Test
    fun `dismiss sets status DISMISSED with the maintainer and time`() =
        runTest {
            val reports = seeded()

            val result = DecideSignalementUseCase(reports).decide(reportId, SignalementDecision.DISMISS, maintainer, now)

            assertThat(result).isEqualTo(DecideSignalementResult.Decided)
            val stored = reports.reports.single()
            assertThat(stored.status).isEqualTo(ReportStatus.DISMISSED)
            assertThat(stored.triagedBy).isEqualTo(maintainer)
            assertThat(stored.triagedAt).isEqualTo(now)
        }

    @Test
    fun `action sets status ACTIONED`() =
        runTest {
            val reports = seeded()

            DecideSignalementUseCase(reports).decide(reportId, SignalementDecision.ACTION, maintainer, now)

            assertThat(reports.reports.single().status).isEqualTo(ReportStatus.ACTIONED)
        }

    @Test
    fun `unknown reportId returns NotFound and touches nothing`() =
        runTest {
            val reports = seeded()
            val unknown = ReportId(UUID.fromString("22222222-2222-7222-8222-222222222222"))

            val result = DecideSignalementUseCase(reports).decide(unknown, SignalementDecision.ACTION, maintainer, now)

            assertThat(result).isInstanceOf(DecideSignalementResult.NotFound::class)
            assertThat(reports.reports.single().status).isEqualTo(ReportStatus.PENDING)
        }

    private fun peer(
        n: Int,
        reason: ReportReason = ReportReason.ERREUR_SENS,
        puzzleId: UUID? = null,
        clueText: String = "Animal qui miaule",
    ) = PlayerReport(
        id = ReportId(UUID(0, n.toLong())),
        wordText = "CHAT",
        clueText = clueText,
        reason = reason,
        note = "note $n",
        puzzleId = puzzleId,
        surface = ReportSurface.SOLO,
        reporterId = null,
        status = ReportStatus.PENDING,
        createdAt = Instant.parse("2026-07-11T09:00:00Z").plusSeconds(n.toLong()),
    )

    private suspend fun queue(reports: InMemorySignalementRepository) = ListSignalementsUseCase(reports).execute(maintainer)

    @Test
    fun `a decision settles the whole group the queue showed and erases its notes`() =
        runTest {
            val reports = InMemorySignalementRepository()
            reports.reports += listOf(peer(1), peer(2), peer(3))
            val group = queue(reports).single()
            assertThat(group.count).isEqualTo(3)

            DecideSignalementUseCase(reports).decide(group.reportId, SignalementDecision.ACTION, maintainer, now)

            assertThat(queue(reports)).isEmpty()
            assertThat(reports.reports.map { it.status }.distinct()).containsExactly(ReportStatus.ACTIONED)
            assertThat(reports.reports.map { it.note }.distinct()).containsExactly(null)
        }

    @Test
    fun `a decision leaves the other groups pending`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val others =
                listOf(
                    peer(1, reason = ReportReason.AMBIGU),
                    peer(2, puzzleId = UUID(1, 1)),
                    peer(3, clueText = "Il ronronne"),
                )
            reports.reports += others + peer(4)

            DecideSignalementUseCase(reports).decide(peer(4).id, SignalementDecision.DISMISS, maintainer, now)

            assertThat(reports.listPending()).isEqualTo(others)
        }

    @Test
    fun `deciding an already-decided report does not re-settle the stale group`() =
        runTest {
            val reports = InMemorySignalementRepository()
            reports.reports += listOf(peer(1), peer(2), peer(3))
            val group = queue(reports).single()
            DecideSignalementUseCase(reports).decide(group.reportId, SignalementDecision.ACTION, maintainer, now)
            val settled = reports.reports.toList()
            val later = now.plusSeconds(3600)
            val otherMaintainer = UserId(UUID.fromString("88888888-8888-7888-8888-888888888888"))

            DecideSignalementUseCase(reports).decide(group.reportId, SignalementDecision.DISMISS, otherMaintainer, later)

            assertThat(reports.reports.toList()).isEqualTo(settled)
        }

    @Test
    fun `a report that came after the queue was read stays pending with its note`() =
        runTest {
            val reports = InMemorySignalementRepository()
            reports.reports += listOf(peer(1), peer(2))
            val seen = queue(reports).single().reportId
            reports.reports += peer(3)

            DecideSignalementUseCase(reports).decide(seen, SignalementDecision.DISMISS, maintainer, now)

            assertThat(reports.listPending()).containsExactly(peer(3))
        }
}
