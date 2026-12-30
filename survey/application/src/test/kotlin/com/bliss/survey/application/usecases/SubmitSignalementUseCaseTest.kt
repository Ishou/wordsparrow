package com.bliss.survey.application.usecases

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.survey.application.ports.EmailSender
import com.bliss.survey.application.ports.GridWordResolver
import com.bliss.survey.application.ports.IdGenerator
import com.bliss.survey.application.ports.OutboundEmail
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

class SubmitSignalementUseCaseTest {
    private val now = Instant.parse("2026-07-11T10:00:00Z")
    private val fixedId = UUID.fromString("11111111-1111-7111-8111-111111111111")
    private val reporter = UserId(UUID.fromString("33333333-3333-7333-8333-333333333333"))
    private val puzzle = UUID.fromString("55555555-5555-7555-8555-555555555555")
    private val maintainer = "maintainer@wordsparrow.io"

    private class FakeEmailSender(
        private val failing: Boolean = false,
    ) : EmailSender {
        val sent = mutableListOf<OutboundEmail>()

        override suspend fun send(email: OutboundEmail) {
            if (failing) throw IllegalStateException("brevo down (simulated)")
            sent += email
        }
    }

    private class FakeGridWordResolver(
        private val word: String? = "ESSE",
    ) : GridWordResolver {
        val calls = mutableListOf<Pair<UUID, String>>()

        override suspend fun resolve(
            puzzleId: UUID,
            clueText: String,
        ): String? {
            calls += puzzleId to clueText
            return word
        }
    }

    private fun useCase(
        reports: InMemorySignalementRepository,
        email: EmailSender,
        resolver: GridWordResolver = FakeGridWordResolver(),
    ): SubmitSignalementUseCase =
        SubmitSignalementUseCase(
            reports = reports,
            ids = IdGenerator { fixedId },
            clock = { now },
            email = email,
            gridWordResolver = resolver,
            tx = passThroughTransactionManager,
            maintainerAddress = maintainer,
        )

    private fun command(
        reason: ReportReason = ReportReason.ERREUR_SENS,
        reporterId: UserId? = reporter,
        wordText: String? = "CHAT",
        puzzleId: UUID? = puzzle,
        surface: ReportSurface = ReportSurface.SOLO,
        note: String? = null,
    ): SubmitSignalementCommand =
        SubmitSignalementCommand(
            wordText = wordText,
            clueText = "Animal qui miaule",
            reason = reason,
            note = note,
            puzzleId = puzzleId,
            surface = surface,
            reporterId = reporterId,
        )

    @Test
    fun `persists a PENDING report and returns its id`() =
        runTest {
            val reports = InMemorySignalementRepository()

            val result = useCase(reports, FakeEmailSender()).execute(command())

            assertThat(result).isInstanceOf(SubmitSignalementResult.Accepted::class)
            val stored = reports.reports.single()
            assertThat(stored.id.value).isEqualTo(fixedId)
            assertThat(stored.status).isEqualTo(ReportStatus.PENDING)
            assertThat(stored.createdAt).isEqualTo(now)
        }

    @Test
    fun `authenticated duplicate returns the existing report id and does not double-insert`() =
        runTest {
            val existingId = ReportId(UUID.fromString("22222222-2222-7222-8222-222222222222"))
            val reports = InMemorySignalementRepository()
            reports.reports +=
                PlayerReport(
                    id = existingId,
                    wordText = "CHAT",
                    clueText = "Animal qui miaule",
                    reason = ReportReason.ERREUR_SENS,
                    note = null,
                    puzzleId = puzzle,
                    surface = ReportSurface.SOLO,
                    reporterId = reporter,
                    status = ReportStatus.PENDING,
                    createdAt = now,
                )

            val result = useCase(reports, FakeEmailSender()).execute(command())

            assertThat(result).isEqualTo(SubmitSignalementResult.DuplicateIgnored(existingId))
            assertThat(reports.reports).hasSize(1)
        }

    @Test
    fun `authenticated report without puzzleId is not deduplicated`() =
        runTest {
            val reports = InMemorySignalementRepository()

            useCase(reports, FakeEmailSender()).execute(command(puzzleId = null))
            useCase(reports, FakeEmailSender()).execute(command(puzzleId = null))

            assertThat(reports.reports).hasSize(2)
        }

    @Test
    fun `resolves the answer word from the grid and persists it, ignoring the client wordText`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val resolver = FakeGridWordResolver(word = "ESSE")

            useCase(reports, FakeEmailSender(), resolver).execute(command(wordText = "CHAT"))

            assertThat(reports.reports.single().wordText).isEqualTo("ESSE")
            assertThat(resolver.calls).isEqualTo(listOf(puzzle to "Animal qui miaule"))
        }

    @Test
    fun `grid unreachable resolves null, and the report is still accepted with no word`() =
        runTest {
            val reports = InMemorySignalementRepository()

            val result =
                useCase(reports, FakeEmailSender(), FakeGridWordResolver(word = null))
                    .execute(command(wordText = "CHAT"))

            assertThat(result).isInstanceOf(SubmitSignalementResult.Accepted::class)
            assertThat(reports.reports.single().wordText).isNull()
        }

    @Test
    fun `puzzle surface without puzzleId skips resolution and the report is still accepted with no word`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val resolver = FakeGridWordResolver()

            val result =
                useCase(reports, FakeEmailSender(), resolver)
                    .execute(command(puzzleId = null, reporterId = null))

            assertThat(result).isInstanceOf(SubmitSignalementResult.Accepted::class)
            assertThat(resolver.calls).isEmpty()
            assertThat(reports.reports.single().wordText).isNull()
        }

    @Test
    fun `mini_game surface skips resolution entirely`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val resolver = FakeGridWordResolver()

            useCase(reports, FakeEmailSender(), resolver)
                .execute(command(surface = ReportSurface.MINI_GAME, puzzleId = null, reporterId = null))

            assertThat(resolver.calls).isEmpty()
            assertThat(reports.reports.single().wordText).isNull()
        }

    @Test
    fun `race loser returns the winner's existing report id`() =
        runTest {
            // Pre-check misses (winner not yet committed), insert loses the unique-index race, post-insert lookup finds the winner.
            val winnerId = ReportId(UUID.fromString("44444444-4444-7444-8444-444444444444"))
            val racingReports =
                object : InMemorySignalementRepository() {
                    var findCalls = 0

                    override suspend fun findExisting(
                        reporterId: UserId,
                        clueText: String,
                        puzzleId: UUID?,
                    ): ReportId? {
                        findCalls++
                        return if (findCalls == 1) null else winnerId
                    }

                    override suspend fun insert(report: PlayerReport) = false
                }

            val result = useCase(racingReports, FakeEmailSender()).execute(command())

            assertThat(result).isEqualTo(SubmitSignalementResult.DuplicateIgnored(winnerId))
        }

    @Test
    fun `harm email send failure still returns Accepted and keeps the report`() =
        runTest {
            val reports = InMemorySignalementRepository()

            val result =
                useCase(reports, FakeEmailSender(failing = true))
                    .execute(command(reason = ReportReason.MOT_OFFENSANT))

            assertThat(result).isInstanceOf(SubmitSignalementResult.Accepted::class)
            assertThat(reports.reports).hasSize(1)
        }

    @Test
    fun `anonymous report is never deduplicated`() =
        runTest {
            val reports = InMemorySignalementRepository()

            useCase(reports, FakeEmailSender()).execute(command(reporterId = null))
            useCase(reports, FakeEmailSender()).execute(command(reporterId = null))

            assertThat(reports.reports).hasSize(2)
        }

    @Test
    fun `harm reason sends one email to the maintainer address`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val email = FakeEmailSender()

            useCase(reports, email).execute(command(reason = ReportReason.MOT_OFFENSANT))

            assertThat(email.sent).hasSize(1)
            assertThat(email.sent.single().to).isEqualTo(maintainer)
            assertThat(
                email.sent
                    .single()
                    .subject
                    .contains("mot_offensant"),
            ).isTrue()
        }

    @Test
    fun `harm email carries the grid-resolved word, not the client wordText`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val email = FakeEmailSender()

            useCase(reports, email, FakeGridWordResolver(word = "ESSE"))
                .execute(command(reason = ReportReason.MOT_OFFENSANT, wordText = "CHAT"))

            val body = email.sent.single()
            assertThat(body.subject.contains("ESSE")).isTrue()
            assertThat(body.textBody.contains("Mot : ESSE")).isTrue()
        }

    @Test
    fun `harm email leaves the note out and links to the reports page, which keeps it`() =
        runTest {
            for (reason in listOf(ReportReason.MOT_OFFENSANT, ReportReason.DEFINITION_OFFENSANTE)) {
                val reports = InMemorySignalementRepository()
                val email = FakeEmailSender()

                useCase(reports, email).execute(command(reason = reason, note = "ma remarque"))

                val sent = email.sent.single()
                assertThat(sent.subject + sent.textBody).doesNotContain("ma remarque")
                assertThat(sent.textBody).contains("Définition : Animal qui miaule")
                assertThat(sent.textBody).contains("https://wordsparrow.io/signalements")
                assertThat(ListSignalementsUseCase(reports).execute(reporter).single().latestNote).isEqualTo("ma remarque")
            }
        }

    @Test
    fun `quality reason sends no email`() =
        runTest {
            val reports = InMemorySignalementRepository()
            val email = FakeEmailSender()

            useCase(reports, email).execute(command(reason = ReportReason.TROP_FACILE))

            assertThat(email.sent).hasSize(0)
        }
}
