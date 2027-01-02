package com.bliss.game.infrastructure.events

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.Player
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryFriendGroupRepository
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemoryLobbyWriteCoordinator
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.time.Instant

class DeleteAccountTest {
    private val now = Instant.parse("2026-05-11T10:00:00Z")
    private val account = UserId("11111111-1111-1111-1111-111111111111")
    private val seat = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000001"), Pseudonym("Alice"), now, userId = account)
    private val host = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000002"), Pseudonym("Bob"), now, seat = 1)

    @Test
    fun `the account is refused by the time its seats are given up`() =
        runTest {
            val store = InMemoryLobbyRepository()
            val (seated, other) = listOf(lobby(seat, host), lobby(host)).onEach { store.save(it) }
            val lobbies =
                object : LobbyRepository by store {
                    override suspend fun anonymizeUserSeats(
                        conn: Connection,
                        userId: UserId,
                        replacementPseudonym: Pseudonym,
                        now: Instant,
                    ): Set<LobbyId> {
                        assertFailure { store.mutate(other.id) { it.copy(players = it.players + (seat.playerId to seat)) } }
                            .isInstanceOf<AccountDeletedException>()
                        return store.anonymizeUserSeats(conn, userId, replacementPseudonym, now)
                    }
                }

            assertThat(lobbies.deleteAccount(account, InMemoryLobbyWriteCoordinator(), groups(), now)).isEqualTo(setOf(seated.id))

            val left = store.findById(seated.id)!!.players.values
            assertThat(left.map { it.userId to it.pseudonym.value }.toSet()).isEqualTo(setOf(null to "Joueur supprimé", null to "Bob"))
        }

    @Test
    fun `the account leaves its groups too`() =
        runTest {
            val groups = groups()
            val alice = GroupPlayer.Account(account)
            groups.create(alice, seat.pseudonym, GroupName.of("Nous"))

            InMemoryLobbyRepository().deleteAccount(account, InMemoryLobbyWriteCoordinator(), groups, now)

            assertThat(groups.list(alice)).isEqualTo(emptyList())
        }

    @Test
    fun `a renamed account takes its new name in lobbies and groups`() =
        runTest {
            val groups = groups()
            val alice = GroupPlayer.Account(account)
            val name = Pseudonym("Alicia")
            groups.create(alice, seat.pseudonym, GroupName.of("Nous"))
            val store = InMemoryLobbyRepository()
            val seated = lobby(seat).also { store.save(it) }

            assertThat(store.renameAccount(account, name, InMemoryLobbyWriteCoordinator(), groups)).isEqualTo(setOf(seated.id))

            assertThat(
                store
                    .findById(seated.id)
                    ?.players
                    ?.values
                    ?.map { it.pseudonym },
            ).isEqualTo(listOf(name))
            assertThat(
                groups
                    .list(alice)
                    .single()
                    .members
                    .map { it.pseudonym },
            ).isEqualTo(listOf(name))
        }

    private fun groups() =
        FriendGroupUseCases(
            InMemoryFriendGroupRepository(),
            object : Clock {
                override fun now() = now
            },
        )

    private fun lobby(vararg players: Player) =
        Lobby(
            id = LobbyId.generate(),
            ownerSessionId = host.sessionId,
            state = LobbyLifecycleState.WAITING,
            gridConfig = GridConfig(10, 10),
            players = players.associateBy { it.playerId },
            game = null,
            lastActivityAt = now,
            code = LobbyCode.generate(),
        )
}
