package com.bliss.grid.infrastructure.persistence

import kotlinx.coroutines.runBlocking
import java.sql.Connection
import java.util.UUID

class InMemoryAuthoredPuzzleRepositoryTest : AuthoredPuzzleRepositoryContract() {
    override val repository = InMemoryAuthoredPuzzleRepository()

    override fun <T> onConnection(block: (Connection) -> T): T =
        runBlocking { InMemoryHintWriteCoordinator().withUserLock(UUID.randomUUID()) { block(it) } }
}
