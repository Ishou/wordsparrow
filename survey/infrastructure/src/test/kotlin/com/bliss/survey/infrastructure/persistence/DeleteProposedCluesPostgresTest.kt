package com.bliss.survey.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEqualTo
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
class DeleteProposedCluesPostgresTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource

    private val author = UUID.randomUUID()
    private val other = UUID.randomUUID()
    private val proposed = UUID.randomUUID()
    private val corpus = UUID.randomUUID()
    private val otherCorpus = UUID.randomUUID()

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
    fun `clues the player asked to delete go with every rating on them, and nothing else goes`() =
        runTest {
            seed()
            execute("UPDATE proposed_by SET opted_out = true WHERE user_id = '$author'")

            repeat(2) { deleteAccount() }

            // The proposed clue that was in the corpus before stays: only its link to the player goes.
            assertThat(column("SELECT item_id FROM survey_items")).containsExactlyInAnyOrder("$corpus", "$otherCorpus")
            assertThat(
                column("SELECT concat_ws(' ', item_id, coalesce(user_id::text, '-'), coalesce(proposed_item_id::text, '-')) FROM ratings"),
            ).containsExactlyInAnyOrder("$corpus - -", "$corpus $other -")
            assertThat(column("SELECT right_item_id FROM pair_ratings")).containsExactlyInAnyOrder("$otherCorpus")
            assertThat(column("SELECT user_id FROM proposed_by")).isEqualTo(emptyList())
            assertThat(column("SELECT clue_text FROM player_reports")).containsExactlyInAnyOrder("def $proposed")
        }

    @Test
    fun `without that choice the clues and their ratings stay, without the player`() =
        runTest {
            seed()

            deleteAccount()

            assertThat(column("SELECT item_id FROM survey_items")).containsExactlyInAnyOrder("$proposed", "$corpus", "$otherCorpus")
            assertThat(column("SELECT count(*) FROM ratings")).containsExactlyInAnyOrder("4")
            assertThat(column("SELECT count(*) FROM pair_ratings")).containsExactlyInAnyOrder("2")
            assertThat(column("SELECT count(*) FROM ratings WHERE user_id = '$author'")).containsExactlyInAnyOrder("0")
            assertThat(column("SELECT user_id FROM proposed_by")).isEqualTo(emptyList())
        }

    private fun seed() {
        item(proposed, "rater_proposed")
        item(corpus, "gold")
        item(otherCorpus, "gold")
        listOf(proposed, corpus).forEach {
            execute("INSERT INTO proposed_by (proposed_item_id, user_id) VALUES ('$it', '$author')")
        }
        rating(corpus, author, "'$proposed'")
        rating(proposed, author)
        rating(proposed, other)
        rating(corpus, other)
        pair(proposed)
        pair(otherCorpus)
        execute(
            "INSERT INTO player_reports (report_id, word_text, clue_text, reason, surface, reporter_id, status, created_at) " +
                "VALUES (gen_random_uuid(), 'PAIN', 'def $proposed', 'erreur_sens', 'solo', '$other', 'pending', now())",
        )
    }

    private fun item(
        id: UUID,
        source: String,
    ) = execute(
        "INSERT INTO survey_items (item_id, mot, definition, pos, categorie, style, force_claimed, longueur, source, " +
            "source_batch, tier) VALUES ('$id', 'PAIN', 'def $id', 'nom_commun', 'nourriture', 'definition_directe', " +
            "1, 4, '$source', 'b', 'mid')",
    )

    private fun rating(
        item: UUID,
        user: UUID,
        proposedItem: String = "NULL",
    ) = execute(
        "INSERT INTO ratings (rating_id, item_id, user_id, submitted_as, qualite, difficulte, proposed_item_id) " +
            "VALUES (gen_random_uuid(), '$item', '$user', 'auth', 4, 3, $proposedItem)",
    )

    private fun pair(right: UUID) =
        execute(
            "INSERT INTO pair_ratings (id, left_item_id, right_item_id, user_id, verdict, difficulte) " +
                "VALUES (gen_random_uuid(), '$corpus', '$right', '$other', 'left_wins', 3)",
        )

    private suspend fun deleteAccount() =
        AnonymizeUserRatingsUseCase(
            PgRatingRepository(dataSource),
            PgPairRatingRepository(dataSource),
            PgProposedByRepository(dataSource),
            PgSurveyItemRepository(dataSource),
            PgUserProgressRepository(dataSource),
            PgMaintainerRoleRepository(dataSource),
            PgActionLogRepository(dataSource),
            PgSignalementRepository(dataSource),
        ).execute(UserId(author))

    private fun column(sql: String): List<String> =
        dataSource.connection.use { conn ->
            conn.createStatement().use { stmt ->
                stmt.executeQuery(sql).use { rs -> buildList { while (rs.next()) add(rs.getString(1)) } }
            }
        }

    private fun execute(sql: String) {
        dataSource.connection.use { conn -> conn.createStatement().use { it.execute(sql) } }
    }
}
