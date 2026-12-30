package com.bliss.survey.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.containsExactlyInAnyOrder
import com.bliss.survey.application.usecases.AnonymizeUserRatingsUseCase
import com.bliss.survey.domain.model.UserId
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class UnlinkPairRatingsPostgresTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource

    private val left = UUID.randomUUID()
    private val right = UUID.randomUUID()
    private val first = UUID.randomUUID()
    private val second = UUID.randomUUID()
    private val other = UUID.randomUUID()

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
    fun reset() = SurveyTestcontainer.truncateAll(dataSource)

    @Test
    fun `deleted accounts leave their pair ratings without a link, also when the message comes twice`() =
        runTest {
            seedItems()
            listOf(first, second, other).forEach { ratePair(it) }

            repeat(2) { deleteAccount(first) }
            // Same pair, same null user: the unique index covers linked rows only.
            deleteAccount(second)

            assertThat(rows()).containsExactlyInAnyOrder(UNLINKED, UNLINKED, linkedTo(other))
        }

    private suspend fun deleteAccount(user: UUID) =
        AnonymizeUserRatingsUseCase(
            PgRatingRepository(dataSource),
            PgPairRatingRepository(dataSource),
            PgProposedByRepository(dataSource),
            PgSurveyItemRepository(dataSource),
            PgUserProgressRepository(dataSource),
            PgMaintainerRoleRepository(dataSource),
            PgActionLogRepository(dataSource),
            PgSignalementRepository(dataSource),
        ).execute(UserId(user))

    private fun seedItems() =
        listOf(left, right).forEach {
            execute(
                "INSERT INTO survey_items (item_id, mot, definition, pos, categorie, style, force_claimed, longueur, " +
                    "source, source_batch, tier) VALUES ('$it', 'PAIN', 'def $it', 'nom_commun', 'nourriture', " +
                    "'definition_directe', 1, 4, 'gold', 'b', 'mid')",
            )
        }

    private fun ratePair(user: UUID) =
        execute(
            "INSERT INTO pair_ratings (id, left_item_id, right_item_id, user_id, verdict, difficulte, latency_ms, created_at) " +
                "VALUES (gen_random_uuid(), '$left', '$right', '$user', 'left_wins', 3, 900, '2026-05-25T12:34:56Z')",
        )

    private fun rows(): List<String> =
        dataSource.connection.use { conn ->
            conn.createStatement().use { stmt ->
                val sql =
                    "SELECT concat_ws(' ', coalesce(user_id::text, '-'), coalesce(latency_ms::text, '-'), " +
                        "to_char(created_at, 'YYYY-MM-DD MI:SS'), verdict, difficulte) FROM pair_ratings"
                stmt.executeQuery(sql).use { rs -> buildList { while (rs.next()) add(rs.getString(1)) } }
            }
        }

    private fun linkedTo(user: UUID) = "$user 900 2026-05-25 34:56 left_wins 3"

    private fun execute(sql: String) {
        dataSource.connection.use { conn -> conn.createStatement().use { it.execute(sql) } }
    }

    private companion object {
        const val UNLINKED = "- - 2026-05-01 00:00 left_wins 3"
    }
}
