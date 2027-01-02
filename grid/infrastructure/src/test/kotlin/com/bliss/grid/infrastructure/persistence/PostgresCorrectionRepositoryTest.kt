package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.grid.application.correction.BackfillStatus
import com.bliss.grid.application.correction.GuardedRecord
import com.bliss.grid.application.correction.SeedReplacement
import com.bliss.grid.domain.correction.ClueCorrection
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CyclicBarrier

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresCorrectionRepositoryTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var repository: PostgresCorrectionRepository

    private val maintainer = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6d")

    @BeforeAll
    fun startPostgres() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        pg = PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine")).apply { start() }
        dataSource =
            HikariDataSource(
                HikariConfig().apply {
                    jdbcUrl = pg.jdbcUrl
                    username = pg.username
                    password = pg.password
                },
            )
        Flyway
            .configure()
            .dataSource(dataSource)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        repository = PostgresCorrectionRepository(dataSource)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTable() {
        if (!::dataSource.isInitialized) return
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.executeUpdate("TRUNCATE clue_corrections") }
        }
    }

    @Test
    fun `record persists a replace and progress reports the initial pending state`() {
        val id =
            repository.record(
                ClueCorrection(
                    ClueCorrection.Kind.REPLACE,
                    oldClueText = "Capitale",
                    wordText = "PARIS",
                    newClueText = "Capitale de la France",
                ),
                maintainer,
            )

        val progress = repository.progress(id)!!
        assertThat(progress.correctionId).isEqualTo(id)
        assertThat(progress.kind).isEqualTo(ClueCorrection.Kind.REPLACE)
        assertThat(progress.backfillStatus).isEqualTo(BackfillStatus.PENDING)
        assertThat(progress.gridsMatched).isNull()
        assertThat(progress.gridsPatched).isEqualTo(0)
    }

    @Test
    fun `active keeps exported corrections so a regressed corpus stays corrected`() {
        val kept =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "A", newClueText = "B"),
                maintainer,
            )
        val exported =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.FORBID_CLUE, oldClueText = "C"),
                maintainer,
            )
        markExported(exported)

        val active = repository.active()
        assertThat(active.map { it.oldClueText }).containsExactlyInAnyOrder("A", "C")
        assertThat(repository.progress(kept)!!.kind).isEqualTo(ClueCorrection.Kind.REPLACE)
    }

    @Test
    fun `active returns corrections oldest-to-newest so the overlay supersedes with the newest`() {
        repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "K", newClueText = "V1"), maintainer)
        repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "K", newClueText = "V2"), maintainer)

        assertThat(repository.active().map { it.newClueText }).containsExactly("V1", "V2")
    }

    @Test
    fun `findReversible matches replace by clue text and blocklist by word`() {
        val replaceId =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new", wordText = "CHAT"),
                maintainer,
            )
        repository.record(ClueCorrection(ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "CHAT"), maintainer)

        val byClue = repository.findReversible("old", null)
        assertThat(byClue.map { it.kind }).containsExactly(ClueCorrection.Kind.REPLACE)
        assertThat(byClue.single().id).isEqualTo(replaceId)

        val byWord = repository.findReversible("unrelated clue", "chat")
        assertThat(byWord.map { it.kind }).containsExactly(ClueCorrection.Kind.BLOCKLIST_WORD)
    }

    @Test
    fun `findReversible matches a blocklist correction whose word_text was stored lower or mixed case`() {
        repository.record(ClueCorrection(ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "chat"), maintainer)

        val byWord = repository.findReversible("unrelated clue", "CHAT")

        assertThat(byWord.map { it.kind }).containsExactly(ClueCorrection.Kind.BLOCKLIST_WORD)
    }

    @Test
    fun `findReversible narrows a replace match by wordText when two corrections share the same old clue text`() {
        val chatId =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new chat", wordText = "CHAT"),
                maintainer,
            )
        repository.record(
            ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new chien", wordText = "CHIEN"),
            maintainer,
        )

        val matched = repository.findReversible("old", "chat")

        assertThat(matched.map { it.id }).containsExactly(chatId)
    }

    @Test
    fun `deactivate drops a correction from active and findReversible`() {
        val id = repository.record(ClueCorrection(ClueCorrection.Kind.FORBID_CLUE, oldClueText = "old", wordText = "CHAT"), maintainer)

        repository.deactivate(id)

        assertThat(repository.active()).isEmpty()
        assertThat(repository.findReversible("old", "chat")).isEmpty()
    }

    @Test
    fun `guarded forbid records when the word keeps a clue and rejects the next one that empties it`() {
        val first = repository.recordForbidGuarded(forbid("Verbe etre"), maintainer, emptiesEst("Verbe etre"))
        val second = repository.recordForbidGuarded(forbid("Point cardinal"), maintainer, emptiesEst("Point cardinal"))

        assertThat(first).isInstanceOf(GuardedRecord.Recorded::class)
        assertThat(second).isEqualTo(GuardedRecord.LastClueForbidden)
        assertThat(repository.active().map { it.oldClueText }).containsExactly("Verbe etre")
    }

    @Test
    fun `two concurrent forbids on the same word's two clues let exactly one win`() {
        val barrier = CyclicBarrier(2)
        val results = ConcurrentLinkedQueue<GuardedRecord>()
        val clues = listOf("Verbe etre", "Point cardinal")
        val threads =
            clues.map { clue ->
                Thread {
                    barrier.await()
                    results += repository.recordForbidGuarded(forbid(clue), maintainer, emptiesEst(clue))
                }
            }
        threads.forEach { it.start() }
        threads.forEach { it.join() }

        assertThat(results.count { it is GuardedRecord.Recorded }).isEqualTo(1)
        assertThat(results.count { it == GuardedRecord.LastClueForbidden }).isEqualTo(1)
        assertThat(repository.active().size).isEqualTo(1)
    }

    @Test
    fun `reverseGuarded records the compensate result and deactivates the match`() {
        val original =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new", wordText = "CHAT"),
                maintainer,
            )

        val kind =
            repository.reverseGuarded("old", "chat", maintainer) { match ->
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = match.newClueText, newClueText = match.oldClueText)
            }

        assertThat(kind).isEqualTo(ClueCorrection.Kind.REPLACE)
        assertThat(repository.progress(original)!!.kind).isEqualTo(ClueCorrection.Kind.REPLACE)
        assertThat(repository.active().map { it.oldClueText }).containsExactly("new")
    }

    @Test
    fun `a reverse narrowed to a word also finds a correction recorded without one, never another word's`() {
        val old = ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new")
        repository.record(old, maintainer)
        repository.record(old.copy(wordText = "CHIEN"), maintainer)

        assertThat(repository.findReversible("old", "chat").map { it.wordText }).containsExactly(null)
    }

    @Test
    fun `two concurrent reverses of the same blocklist correction let exactly one win`() {
        repository.record(ClueCorrection(ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "CHAT"), maintainer)
        val barrier = CyclicBarrier(2)
        // ConcurrentLinkedQueue rejects null elements, so track wins as Boolean rather than the nullable Kind? result.
        val results = ConcurrentLinkedQueue<Boolean>()
        val threads =
            List(2) {
                Thread {
                    barrier.await()
                    val kind = repository.reverseGuarded("unrelated clue", "chat", maintainer) { null }
                    results += (kind == ClueCorrection.Kind.BLOCKLIST_WORD)
                }
            }
        threads.forEach { it.start() }
        threads.forEach { it.join() }

        assertThat(results.count { it }).isEqualTo(1)
        assertThat(results.count { !it }).isEqualTo(1)
        assertThat(repository.active()).isEmpty()
    }

    @Test
    fun `two concurrent reverses of the same replace correction with and without wordText let exactly one win`() {
        repository.record(
            ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new", wordText = "CHAT"),
            maintainer,
        )
        val barrier = CyclicBarrier(2)
        val results = ConcurrentLinkedQueue<Boolean>()
        val calls = listOf<String?>(null, "chat")
        val threads =
            calls.map { wordText ->
                Thread {
                    barrier.await()
                    val kind =
                        repository.reverseGuarded("old", wordText, maintainer) { match ->
                            ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = match.newClueText, newClueText = match.oldClueText)
                        }
                    results += (kind == ClueCorrection.Kind.REPLACE)
                }
            }
        threads.forEach { it.start() }
        threads.forEach { it.join() }

        assertThat(results.count { it }).isEqualTo(1)
        assertThat(results.count { !it }).isEqualTo(1)
        assertThat(repository.active().count { it.oldClueText == "new" }).isEqualTo(1)
    }

    @Test
    fun `progress is null for an unknown id`() {
        assertThat(repository.progress(UUID.randomUUID())).isNull()
    }

    @Test
    fun `begin heartbeat and complete drive the backfill lifecycle`() {
        val id =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", wordText = "MOT", newClueText = "new"),
                maintainer,
            )

        repository.beginBackfill(id, gridsMatched = 4)
        repository.heartbeatBackfill(id, patchedDelta = 3)
        repository.heartbeatBackfill(id, patchedDelta = 1)

        val running = repository.progress(id)!!
        assertThat(running.backfillStatus).isEqualTo(BackfillStatus.RUNNING)
        assertThat(running.gridsMatched).isEqualTo(4)
        assertThat(running.gridsPatched).isEqualTo(4)

        repository.completeBackfill(id)
        assertThat(repository.progress(id)!!.backfillStatus).isEqualTo(BackfillStatus.DONE)
    }

    @Test
    fun `backfillJobs returns pending and running corrections and omits done ones`() {
        val pending =
            repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "P", newClueText = "PP"), maintainer)
        val running =
            repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "R", newClueText = "RR"), maintainer)
        val done =
            repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "D", newClueText = "DD"), maintainer)
        repository.beginBackfill(running, 1)
        repository.beginBackfill(done, 0)
        repository.completeBackfill(done)

        assertThat(repository.backfillJobs().map { it.correctionId }).containsExactlyInAnyOrder(pending, running)
    }

    @Test
    fun `failBackfill records the error and marks the correction failed`() {
        val id =
            repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "old", newClueText = "new"), maintainer)
        repository.beginBackfill(id, 2)

        repository.failBackfill(id, "boom on puzzle X")

        assertThat(repository.progress(id)!!.backfillStatus).isEqualTo(BackfillStatus.FAILED)
    }

    @Test
    fun `exportableCorrections returns un-exported replace-with-word and markExported stamps it`() {
        val replace =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "Souffrance", wordText = "PAIN", newClueText = "Aliment"),
                maintainer,
            )
        repository.record(ClueCorrection(ClueCorrection.Kind.FORBID_CLUE, oldClueText = "x", wordText = "MOT"), maintainer)
        repository.record(ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "y", newClueText = "z"), maintainer)

        val exportable = repository.exportableCorrections()
        assertThat(exportable.map { it.correctionId }).containsExactly(replace)
        assertThat(exportable.single().wordText).isEqualTo("PAIN")

        repository.markExported(replace)
        assertThat(repository.exportableCorrections()).isEmpty()
    }

    @Test
    fun `seedReplacements inserts a pending backfill that is pre-exported so the override flush skips it`() {
        val result =
            repository.seedReplacements(
                listOf(SeedReplacement(wordText = "MENACEES", oldClueText = "Faites peur a", newClueText = "Effrayees")),
                maintainer,
            )

        assertThat(result.inserted).isEqualTo(1)
        // Pending so --process-corrections patches the grids...
        assertThat(repository.backfillJobs().map { it.correction.oldClueText }).containsExactly("Faites peur a")
        // ...but already exported so the offline override flush leaves it alone.
        assertThat(repository.exportableCorrections()).isEmpty()
    }

    @Test
    fun `seedReplacements is idempotent - a re-run of the same word and clue inserts nothing`() {
        val row = SeedReplacement(wordText = "CLOS", oldClueText = "Fermer", newClueText = "Ferme")

        val first = repository.seedReplacements(listOf(row), maintainer)
        val second = repository.seedReplacements(listOf(row), maintainer)

        assertThat(first.inserted).isEqualTo(1)
        assertThat(second.inserted).isEqualTo(0)
        assertThat(second.skippedExisting).isEqualTo(1)
        assertThat(repository.backfillJobs()).hasSize(1)
    }

    @Test
    fun `seedReplacements yields to a live maintainer correction on the same word and clue`() {
        repository.record(
            ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "Fermer", wordText = "clos", newClueText = "Deja ferme"),
            maintainer,
        )

        val result =
            repository.seedReplacements(
                listOf(SeedReplacement(wordText = "CLOS", oldClueText = "Fermer", newClueText = "Ferme")),
                maintainer,
            )

        assertThat(result.inserted).isEqualTo(0)
        assertThat(result.skippedExisting).isEqualTo(1)
    }

    @Test
    fun `seedReplacements re-seeds once a prior correction on the same word and clue was reverted`() {
        val id =
            repository.record(
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "Fermer", wordText = "CLOS", newClueText = "Deja ferme"),
                maintainer,
            )
        repository.deactivate(id)

        val result =
            repository.seedReplacements(
                listOf(SeedReplacement(wordText = "CLOS", oldClueText = "Fermer", newClueText = "Ferme")),
                maintainer,
            )

        assertThat(result.inserted).isEqualTo(1)
    }

    private fun forbid(oldClueText: String): ClueCorrection =
        ClueCorrection(ClueCorrection.Kind.FORBID_CLUE, oldClueText = oldClueText, wordText = "EST")

    // Models corpus word EST={Verbe etre, Point cardinal}; empties only once every base clue is forbidden.
    private fun emptiesEst(newForbid: String): (List<ClueCorrection>) -> Boolean =
        { active ->
            val base = setOf("Verbe etre", "Point cardinal")
            val forbidden = active.filter { it.kind == ClueCorrection.Kind.FORBID_CLUE }.map { it.oldClueText } + newForbid
            (base - forbidden.toSet()).isEmpty()
        }

    private fun markExported(id: UUID) {
        dataSource.connection.use { conn ->
            conn.prepareStatement("UPDATE clue_corrections SET exported_at = now() WHERE correction_id = ?").use { stmt ->
                stmt.setObject(1, id)
                stmt.executeUpdate()
            }
        }
    }
}
