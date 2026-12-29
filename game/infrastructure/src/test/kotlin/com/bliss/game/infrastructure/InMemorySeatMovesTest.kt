package com.bliss.game.infrastructure

import com.bliss.game.application.ports.LobbyRepository
import java.lang.reflect.Proxy
import java.sql.Connection

class InMemorySeatMovesTest : SeatMovesContract() {
    override val repo: LobbyRepository = InMemoryLobbyRepository()

    private val unusedConnection =
        Proxy.newProxyInstance(Connection::class.java.classLoader, arrayOf(Connection::class.java)) { _, _, _ -> null } as Connection

    override suspend fun <T> withConn(block: suspend (Connection) -> T): T = block(unusedConnection)
}
