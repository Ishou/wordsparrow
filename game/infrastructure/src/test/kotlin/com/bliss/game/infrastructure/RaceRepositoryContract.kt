package com.bliss.game.infrastructure

import assertk.assertThat
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.game.application.ports.EraseSessionResult
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.time.Instant
import java.util.UUID

private val inMemorySecrets = InMemorySessionSecretRepository()

class InMemoryRaceRepositoryTest :
    RaceRepositoryContract<InMemoryLobbyRepository>({ InMemoryLobbyRepository(inMemorySecrets) }, { inMemorySecrets }) {
    override suspend fun <R> withConn(block: suspend (Connection) -> R): R = InMemoryLobbyWriteCoordinator().withUserLock(account, block)
}

/** What every store of races does, whatever it is made of. */
abstract class RaceRepositoryContract<T>(
    store: () -> T,
    secretStore: () -> SessionSecretRepository,
) where T : LobbyRepository, T : RaceRepository {
    private val races: T by lazy(store)
    private val lobbies: LobbyRepository get() = races
    private val secrets: SessionSecretRepository by lazy(secretStore)

    protected abstract suspend fun <R> withConn(block: suspend (Connection) -> R): R

    private val now = Instant.parse("2026-12-29T10:00:00Z")
    private val alice = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"), Pseudonym("Alice"), now)
    protected val account = UserId("11111111-1111-1111-1111-111111111111")
    private val bob = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c"), Pseudonym("Bob"), now.plusSeconds(1), account, seat = 1)
    private val word = mapOf(Position(0, 0) to Letter('L'), Position(0, 1) to Letter('A'))
    private val puzzle =
        GamePuzzle(UUID(0, 1), "Grille", "fr", 5, 5, word.map { (position, letter) -> LetterCell(position, letter) }, emptyList(), now)
    private val waiting =
        Lobby(
            id = LobbyId("7gQ2xK9p"),
            ownerSessionId = alice.sessionId,
            players = listOf(alice, bob).associateBy { it.playerId },
            state = LobbyLifecycleState.WAITING,
            gridConfig = GridConfig(5, 5),
            game = null,
            lastActivityAt = now,
            code = LobbyCode("A2B3C4"),
            mode = LobbyMode.RACE,
        )

    private suspend fun change(rule: Race.() -> Race?): Race = races.mutateRace(waiting.id, rule)!!

    private suspend fun stored(): Race = races.findRace(waiting.id)!!

    private suspend fun started(next: GamePuzzle = puzzle): Race =
        change { start(next, setOf(alice.playerId, bob.playerId), now.plusSeconds(10)) }

    protected suspend fun twoRaces(): Race {
        lobbies.save(waiting)
        started()
        change { finish(alice, 30) }
        return started(puzzle.copy(id = UUID(0, 2)))
    }

    private fun Race.finish(
        player: Player,
        seconds: Long,
    ): Race =
        word.entries
            .fold(this) { race, (position, letter) -> race.write(player.playerId, puzzle.id, position, letter, now.plusSeconds(seconds))!! }
            .lock(player.playerId, puzzle.id, word, now.plusSeconds(seconds))!!

    @Test
    fun `a race is stored whole, letters, locks, ranks, finish times and who gave up`() =
        runTest {
            lobbies.save(waiting)
            started()
            val position = word.keys.first()
            val written = change { finish(bob, 30).write(alice.playerId, puzzle.id, position, Letter('X'), now.plusSeconds(40)) }

            assertThat(stored()).isEqualTo(written)
            assertThat(lobbies.findById(waiting.id)).isEqualTo(written.lobby)

            val cleared = change { write(alice.playerId, puzzle.id, position, null, now.plusSeconds(50)) }
            assertThat(stored()).isEqualTo(cleared)

            val gone = change { giveUp(alice.playerId, puzzle.id, now.plusSeconds(60)) }
            assertThat(gone.grids.values.map { it.gaveUp }).containsExactlyInAnyOrder(true, false)
            assertThat(stored()).isEqualTo(gone)
        }

    @Test
    fun `nothing is written when the rule does not apply or without a race`() =
        runTest {
            assertThat(races.findRace(waiting.id)).isNull()

            lobbies.save(waiting.copy(mode = LobbyMode.TOGETHER))
            assertThat(races.mutateRace(waiting.id) { it }).isNull()

            lobbies.save(waiting)
            val race = started()
            assertThat(races.mutateRace(waiting.id) { null }).isNull()
            assertThat(stored()).isEqualTo(race)
        }

    @Test
    fun `the grids follow a lobby changed on its own, rename and departure`() =
        runTest {
            lobbies.save(waiting)
            val race = started()
            val renamed = alice.copy(pseudonym = Pseudonym("Alix"))

            lobbies.mutate(waiting.id) { it.copy(players = mapOf(alice.playerId to renamed)) }

            assertThat(stored().grids).isEqualTo(mapOf(alice.playerId to race.grids.getValue(alice.playerId).copy(player = renamed)))
        }

    @Test
    fun `a removal is stored whole, seat, code and finished grid, in a race and in a shared game`() =
        runTest {
            val newCode = LobbyCode("Z9Y8X7")
            lobbies.save(waiting)
            started()
            change { finish(bob, 30) }
            assertThat(lobbies.findByUserId(account).map { it.id }).isEqualTo(listOf(waiting.id))

            assertThat(change { removing(bob.playerId, newCode, now.plusSeconds(40)) }).isEqualTo(stored())
            assertThat(stored().grids.keys).isEqualTo(setOf(alice.playerId))
            assertThat(lobbies.findByUserId(account)).isEmpty()
            assertThat(lobbies.findByCode(waiting.code)).isNull()

            val shared = waiting.copy(mode = LobbyMode.TOGETHER)
            lobbies.save(shared)
            lobbies.mutate(waiting.id) { it.removing(bob.playerId, newCode, now) }
            assertThat(lobbies.findByCode(newCode)).isEqualTo(shared.removing(bob.playerId, newCode, now))
        }

    @Test
    fun `a host who gives the race up takes an unfinished grid away`() =
        runTest {
            lobbies.save(waiting)
            started()
            lobbies.relinquishOwnership(waiting.id, alice.sessionId, null, now)
            assertThat(stored().grids.keys).isEqualTo(setOf(bob.playerId))

            lobbies.claimOwnership(waiting.id, bob.sessionId, account, now)
            lobbies.mutate(waiting.id) { it.copy(players = it.players + (alice.playerId to alice)) }
            lobbies.relinquishOwnershipByUser(waiting.id, account, now)
            assertThat(stored().grids).isEmpty()
        }

    @Test
    fun `the next race and the waiting room leave nothing of the race before`() =
        runTest {
            assertThat(twoRaces()).isEqualTo(stored())

            lobbies.mutate(waiting.id) { waiting }
            assertThat(stored()).isEqualTo(Race(waiting))
            assertThat(started()).isEqualTo(stored())

            lobbies.mutate(waiting.id) { waiting }
            lobbies.mutate(waiting.id) { waiting.copy(mode = LobbyMode.TOGETHER) }
            assertThat(races.findRace(waiting.id)).isNull()
        }

    @Test
    fun `a deleted lobby takes its grids along`() =
        runTest {
            lobbies.save(waiting)
            val race = started()
            lobbies.delete(waiting.id)
            lobbies.save(race.lobby)
            assertThat(stored().grids).isEmpty()
        }

    /** A race that both have finished and one of them, or both, has left. */
    private suspend fun finishedWithout(vararg gone: Player): Race {
        lobbies.delete(waiting.id)
        lobbies.save(waiting.copy(ownerUserId = UserId("22222222-2222-2222-2222-222222222222")))
        started()
        change { finish(alice, 30).finish(bob, 40) }
        lobbies.mutate(waiting.id) { it.copy(players = it.players - gone.map { player -> player.playerId }.toSet()) }
        return stored()
    }

    @Test
    fun `signing in, a new name and signing out reach the grid of a player who has left`() =
        runTest {
            val race = finishedWithout(alice, bob)
            val merged = race.grids.getValue(alice.playerId).let { it.copy(player = it.player.copy(userId = account)) }

            assertThat(withConn { lobbies.rebindAnonSeats(it, alice.sessionId, account, alice.pseudonym) }).isEqualTo(setOf(waiting.id))
            assertThat(stored()).isEqualTo(race.copy(grids = mapOf(bob.playerId to merged)))

            assertThat(withConn { lobbies.refreshUserPseudonym(it, account, Pseudonym("Alix")) }).isEqualTo(setOf(waiting.id))
            assertThat(withConn { lobbies.refreshUserPseudonym(it, account, Pseudonym("Alix")) }).isEmpty()
            assertThat(standing()).isEqualTo(bob.playerId to "Alix")

            secrets.remember(alice.sessionId, "hash")
            assertThat(withConn { lobbies.unbindUserSeats(it, account, Pseudonym("Renard")) }).isEqualTo(setOf(waiting.id))
            assertThat(standing()).isEqualTo(alice.playerId to "Renard")
            secrets.forget(alice.sessionId)
        }

    private suspend fun standing(): Pair<PlayerId, String> =
        stored()
            .grids.entries
            .single()
            .let { it.key to it.value.player.pseudonym.value }

    @Test
    fun `signing out without a remembered secret keeps the seat and deletes the grid`() =
        runTest {
            finishedWithout()

            withConn { lobbies.unbindUserSeats(it, account, bob.pseudonym) }

            assertThat(stored().grids.keys).isEqualTo(setOf(alice.playerId))
            assertThat(stored().lobby.players.keys).isEqualTo(setOf(alice.playerId, PlayerId.of(null, bob.sessionId)))
        }

    @Test
    fun `deleting an account or erasing a session deletes its grid, seated or not, and nobody else's`() =
        runTest {
            finishedWithout(bob)
            assertThat(
                withConn {
                    lobbies.anonymizeUserSeats(it, account, Pseudonym("Parti"), Instant.parse("2026-05-11T12:00:00Z"))
                },
            ).isEqualTo(setOf(waiting.id))
            assertThat(stored().grids.keys).isEqualTo(setOf(alice.playerId))

            val race = finishedWithout(alice)
            lobbies.eraseSession(bob.sessionId, null)
            assertThat(stored()).isEqualTo(race)
            assertThat(lobbies.eraseSession(alice.sessionId, null)).isEqualTo(EraseSessionResult.Empty)
            assertThat(stored()).isEqualTo(race.copy(grids = race.grids - alice.playerId))

            lobbies.eraseSession(bob.sessionId, account)
            assertThat(stored().grids).isEmpty()
        }
}
