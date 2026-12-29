package com.bliss.identity.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.doesNotContain
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.sql.BatchUpdateException
import javax.sql.DataSource

class IdentityDatabaseErrorTest {
    @Test
    fun `a refused row does not put its values in the error`() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        val pg = PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine")).apply { start() }
        try {
            System.setProperty(
                "IDENTITY_DATABASE_URL",
                pg.jdbcUrl.replace("jdbc:postgresql://", "postgres://${pg.username}:${pg.password}@"),
            )
            val database = IdentityDatabase(poolName = "identity-errors", maxPoolSize = 2, requireUrl = true)
            try {
                database.start()
                refuseRow(database.dataSource()!!)
            } finally {
                database.stop()
                System.clearProperty("IDENTITY_DATABASE_URL")
            }
        } finally {
            pg.stop()
        }
    }

    private fun refuseRow(dataSource: DataSource) =
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.execute("CREATE TEMP TABLE refused (name TEXT, age INT NOT NULL)") }
            conn.prepareStatement("INSERT INTO refused (name) VALUES (?)").use { ps ->
                ps.setString(1, "SECRET")
                ps.addBatch()
                val error = runCatching { ps.executeBatch() }.exceptionOrNull() as BatchUpdateException
                assertThat(error.stackTraceToString()).doesNotContain("SECRET")
            }
        }
}
