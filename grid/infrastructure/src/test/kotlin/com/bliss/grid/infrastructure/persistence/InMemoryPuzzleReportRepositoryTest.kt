package com.bliss.grid.infrastructure.persistence

import kotlinx.coroutines.runBlocking
import java.sql.Connection
import java.util.UUID

class InMemoryPuzzleReportRepositoryTest : PuzzleReportRepositoryContract() {
    override val authored = InMemoryAuthoredPuzzleRepository()
    override val reports = InMemoryPuzzleReportRepository(authored)

    override fun <T> onConnection(block: (Connection) -> T): T =
        runBlocking { InMemoryHintWriteCoordinator().withUserLock(UUID.randomUUID()) { block(it) } }
}
