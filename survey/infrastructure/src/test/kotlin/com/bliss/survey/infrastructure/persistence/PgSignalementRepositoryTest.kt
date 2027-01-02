package com.bliss.survey.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.survey.application.ports.Clock
import com.bliss.survey.application.usecases.ForgetHandledSignalementsUseCase
import com.bliss.survey.application.usecases.ForgottenSignalements
import com.bliss.survey.domain.model.PlayerReport
import com.bliss.survey.domain.model.ReportId
import com.bliss.survey.domain.model.ReportReason
import com.bliss.survey.domain.model.ReportStatus
import com.bliss.survey.domain.model.ReportSurface
import com.bliss.survey.domain.model.UserId
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import java.time.Instant
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PgSignalementRepositoryTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var reports: PgSignalementRepository

    private val now: Instant = Instant.parse("2026-07-11T10:00:00Z")

    @BeforeAll
    fun startPostgres() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        pg = SurveyTestcontainer.startPostgres()
        dataSource = SurveyTestcontainer.dataSourceFor(pg)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun freshRepo() {
        if (!::dataSource.isInitialized) return
        reports = PgSignalementRepository(dataSource)
    }

    @AfterEach
    fun truncate() {
        if (::dataSource.isInitialized) SurveyTestcontainer.truncateAll(dataSource)
    }

    private fun report(
        id: ReportId = ReportId(UUID.randomUUID()),
        reason: ReportReason = ReportReason.ERREUR_SENS,
        reporterId: UserId? = UserId(UUID.randomUUID()),
        status: ReportStatus = ReportStatus.PENDING,
        wordText: String? = "chat",
        clueText: String = "Petit felin",
        puzzleId: UUID? = UUID.randomUUID(),
        createdAt: Instant = now,
        triagedAt: Instant? = null,
    ): PlayerReport =
        PlayerReport(
            id = id,
            wordText = wordText,
            clueText = clueText,
            reason = reason,
            note = "note libre",
            puzzleId = puzzleId,
            surface = ReportSurface.SOLO,
            reporterId = reporterId,
            status = status,
            createdAt = createdAt,
            triagedAt = triagedAt,
        )

    private suspend fun forget(at: Instant) = ForgetHandledSignalementsUseCase(reports, Clock { at }).execute()

    @Test
    fun `insert and findById round-trips`() =
        runTest {
            val r = report()
            reports.insert(r)
            assertThat(reports.findById(r.id)).isEqualTo(r)
        }

    @Test
    fun `insert an anonymous report round-trips`() =
        runTest {
            val r = report(reporterId = null)
            reports.insert(r)
            assertThat(reports.findById(r.id)?.reporterId).isNull()
        }

    @Test
    fun `findExisting returns the report id for a matching reporter clue and puzzle`() =
        runTest {
            val userId = UserId(UUID.randomUUID())
            val pid = UUID.randomUUID()
            val r = report(reporterId = userId, clueText = "Meilleur ami", puzzleId = pid)
            reports.insert(r)
            assertThat(reports.findExisting(userId, "Meilleur ami", pid)).isEqualTo(r.id)
            assertThat(reports.findExisting(userId, "autre def", pid)).isNull()
        }

    @Test
    fun `findExisting returns null when puzzleId is null`() =
        runTest {
            val userId = UserId(UUID.randomUUID())
            reports.insert(report(reporterId = userId, clueText = "Sans puzzle", puzzleId = null))
            assertThat(reports.findExisting(userId, "Sans puzzle", null)).isNull()
        }

    @Test
    fun `insert a report with no solved word round-trips`() =
        runTest {
            val r = report(wordText = null)
            reports.insert(r)
            assertThat(reports.findById(r.id)?.wordText).isNull()
        }

    @Test
    fun `listPending returns only pending reports ordered by createdAt`() =
        runTest {
            val older = report(status = ReportStatus.PENDING, createdAt = now)
            val newer = report(status = ReportStatus.PENDING, createdAt = now.plusSeconds(60))
            val dismissed = report(status = ReportStatus.DISMISSED)
            reports.insert(newer)
            reports.insert(older)
            reports.insert(dismissed)
            val pending = reports.listPending()
            assertThat(pending).hasSize(2)
            assertThat(pending.map { it.id }).containsExactly(older.id, newer.id)
        }

    @Test
    fun `listHandled returns only non-pending reports, newest triaged first, capped`() =
        runTest {
            val triager = UserId(UUID.randomUUID())
            val actioned = report()
            val dismissed = report()
            val pending = report()
            reports.insert(actioned)
            reports.insert(dismissed)
            reports.insert(pending)
            reports.updateStatus(actioned.id, ReportStatus.ACTIONED, triager, now.plusSeconds(60))
            reports.updateStatus(dismissed.id, ReportStatus.DISMISSED, triager, now.plusSeconds(120))

            assertThat(reports.listHandled(10).map { it.id }).containsExactly(dismissed.id, actioned.id)
            assertThat(reports.listHandled(1)).hasSize(1)
        }

    @Test
    fun `updateStatus records the triage metadata`() =
        runTest {
            val r = report()
            reports.insert(r)
            val triager = UserId(UUID.randomUUID())
            val at = now.plusSeconds(120)
            reports.updateStatus(r.id, ReportStatus.ACTIONED, triager, at)
            val back = reports.findById(r.id)
            assertThat(back).isNotNull()
            assertThat(back?.status).isEqualTo(ReportStatus.ACTIONED)
            assertThat(back?.triagedBy).isEqualTo(triager)
            assertThat(back?.triagedAt).isEqualTo(at)
        }

    @Test
    fun `a decision erases the note of its report and no other, and reopening does not bring it back`() =
        runTest {
            val decisions = listOf(ReportStatus.ACTIONED, ReportStatus.DISMISSED)
            val (actioned, dismissed, pending) = List(3) { report() }.onEach { reports.insert(it) }
            listOf(actioned, dismissed).zip(decisions).forEach { (r, status) ->
                reports.updateStatus(r.id, status, UserId(UUID.randomUUID()), now)
            }

            assertThat(reports.listHandled(10).map { it.note }).containsExactly(null, null)
            assertThat(reports.findById(pending.id)).isEqualTo(pending)

            reports.revertToPending(actioned.id)
            assertThat(reports.findById(actioned.id)).isEqualTo(actioned.copy(note = null))
        }

    @Test
    fun `the notes of reports already handled are erased once, and pending ones stay`() =
        runTest {
            val handled = listOf(ReportStatus.ACTIONED, ReportStatus.DISMISSED).map { report(status = it, triagedAt = now) }
            val pending = report()
            (handled + pending).forEach { reports.insert(it) }

            assertThat(forget(now)).isEqualTo(ForgottenSignalements(notesErased = 2, reportsDeleted = 0))
            assertThat(forget(now)).isEqualTo(ForgottenSignalements(notesErased = 0, reportsDeleted = 0))

            handled.forEach { assertThat(reports.findById(it.id)).isEqualTo(it.copy(note = null)) }
            assertThat(reports.findById(pending.id)).isEqualTo(pending)
        }

    @Test
    fun `a report is deleted one year after it was handled, whenever it was sent, and never while pending`() =
        runTest {
            val old = now.minusSeconds(3L * 365 * 24 * 3600)
            val handled = report(status = ReportStatus.DISMISSED, createdAt = old, triagedAt = now)
            val pending = report(createdAt = old)
            listOf(handled, pending).forEach { reports.insert(it) }
            val oneYearLater = Instant.parse("2027-07-11T10:00:00Z")

            assertThat(forget(oneYearLater.minusMillis(1)).reportsDeleted).isEqualTo(0)
            assertThat(reports.findById(handled.id)).isNotNull()

            assertThat(forget(oneYearLater).reportsDeleted).isEqualTo(1)
            assertThat(forget(oneYearLater)).isEqualTo(ForgottenSignalements(notesErased = 0, reportsDeleted = 0))
            assertThat(reports.findById(handled.id)).isNull()
            assertThat(reports.findById(pending.id)).isEqualTo(pending)
        }

    @Test
    fun `a report reopened then handled again is kept one year from the last decision`() =
        runTest {
            val r = report()
            reports.insert(r)
            val again = now.plusSeconds(3600)
            reports.updateStatus(r.id, ReportStatus.DISMISSED, UserId(UUID.randomUUID()), now)
            reports.revertToPending(r.id)
            val yearAfterFirst = Instant.parse("2027-07-11T10:00:00Z")
            assertThat(forget(yearAfterFirst).reportsDeleted).isEqualTo(0)

            reports.updateStatus(r.id, ReportStatus.ACTIONED, UserId(UUID.randomUUID()), again)
            assertThat(forget(yearAfterFirst).reportsDeleted).isEqualTo(0)
            assertThat(forget(yearAfterFirst.plusSeconds(3600)).reportsDeleted).isEqualTo(1)
        }

    @Test
    fun `revertToPending resets status to pending and clears triage`() =
        runTest {
            val r = report()
            reports.insert(r)
            reports.updateStatus(r.id, ReportStatus.ACTIONED, UserId(UUID.randomUUID()), now.plusSeconds(60))

            reports.revertToPending(r.id)

            val back = reports.findById(r.id)
            assertThat(back?.status).isEqualTo(ReportStatus.PENDING)
            assertThat(back?.triagedAt).isNull()
            assertThat(back?.triagedBy).isNull()
        }

    @Test
    fun `a decision settles the group seen with its report, and reopening any of them brings that group back`() =
        runTest {
            for (puzzle in listOf(UUID.randomUUID(), null)) {
                fun seen(second: Long) = report(puzzleId = puzzle, createdAt = now.plusSeconds(second))
                val group = listOf(seen(1), seen(2), seen(3))
                val apart =
                    listOf(
                        seen(4),
                        seen(1).copy(reason = ReportReason.AMBIGU),
                        seen(1).copy(clueText = "Il ronronne"),
                        report(createdAt = now),
                    )
                val settledBefore = seen(0).copy(status = ReportStatus.DISMISSED, triagedAt = now, note = null)
                (group + apart + settledBefore).forEach { reports.insert(it) }
                val decidedAt = now.plusSeconds(60)
                val triager = UserId(UUID.randomUUID())

                reports.updateStatus(group.last().id, ReportStatus.ACTIONED, triager, decidedAt)

                val settled = group.map { it.copy(status = ReportStatus.ACTIONED, triagedAt = decidedAt, triagedBy = triager, note = null) }
                assertThat(group.map { reports.findById(it.id) }).isEqualTo(settled)
                assertThat(apart.map { reports.findById(it.id) }).isEqualTo(apart)
                assertThat(reports.findById(settledBefore.id)).isEqualTo(settledBefore)

                reports.revertToPending(group.first().id)

                assertThat(group.map { reports.findById(it.id) }).isEqualTo(group.map { it.copy(note = null) })
                assertThat(apart.map { reports.findById(it.id) }).isEqualTo(apart)
                assertThat(reports.findById(settledBefore.id)).isEqualTo(settledBefore)
            }
        }

    @Test
    fun `updateStatus on an already-triaged report does not re-settle its stale group`() =
        runTest {
            val puzzle = UUID.randomUUID()

            fun seen(second: Long) = report(puzzleId = puzzle, createdAt = now.plusSeconds(second))
            val group = listOf(seen(1), seen(2))
            group.forEach { reports.insert(it) }
            val firstTriager = UserId(UUID.randomUUID())
            val firstDecisionAt = now.plusSeconds(60)
            reports.updateStatus(group.last().id, ReportStatus.ACTIONED, firstTriager, firstDecisionAt)
            val settled =
                group.map {
                    it.copy(
                        status = ReportStatus.ACTIONED,
                        triagedAt = firstDecisionAt,
                        triagedBy = firstTriager,
                        note = null,
                    )
                }

            reports.updateStatus(group.last().id, ReportStatus.DISMISSED, UserId(UUID.randomUUID()), now.plusSeconds(120))

            assertThat(group.map { reports.findById(it.id) }).isEqualTo(settled)
        }

    @Test
    fun `anonymiseForUser nulls the reporter id`() =
        runTest {
            val userId = UserId(UUID.randomUUID())
            val r = report(reporterId = userId)
            reports.insert(r)
            reports.anonymiseForUser(userId)
            assertThat(reports.findById(r.id)?.reporterId).isNull()
        }

    @Test
    fun `duplicate authenticated report hits the unique index and returns false, not a raw error`() =
        runTest {
            val userId = UserId(UUID.randomUUID())
            val pid = UUID.randomUUID()
            val first = reports.insert(report(reporterId = userId, clueText = "Predateur", puzzleId = pid))
            val second = reports.insert(report(reporterId = userId, clueText = "Predateur", puzzleId = pid))
            assertThat(first).isTrue()
            assertThat(second).isFalse()
            assertThat(reports.listPending()).hasSize(1)
        }

    @Test
    fun `authenticated reports with a null puzzle are not deduplicated`() =
        runTest {
            val userId = UserId(UUID.randomUUID())
            reports.insert(report(reporterId = userId, clueText = "Sans puzzle", puzzleId = null))
            val second = reports.insert(report(reporterId = userId, clueText = "Sans puzzle", puzzleId = null))
            assertThat(second).isTrue()
            assertThat(reports.listPending()).hasSize(2)
        }

    @Test
    fun `anonymous duplicates are not deduplicated`() =
        runTest {
            val pid = UUID.randomUUID()
            reports.insert(report(reporterId = null, clueText = "Plantigrade", puzzleId = pid))
            val second = reports.insert(report(reporterId = null, clueText = "Plantigrade", puzzleId = pid))
            assertThat(second).isTrue()
            assertThat(reports.listPending()).hasSize(2)
        }
}
