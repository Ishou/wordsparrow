package com.bliss.game.infrastructure

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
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
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class InMemoryRaceRepositoryTest : RaceRepositoryContract<InMemoryLobbyRepository>(::InMemoryLobbyRepository)

/** What every store of races does, whatever it is made of. */
abstract class RaceRepositoryContract<T>(
    store: () -> T,
) where T : LobbyRepository, T : RaceRepository {
    private val races: T by lazy(store)
    private val lobbies: LobbyRepository get() = races
    private val now = Instant.parse("2026-12-29T10:00:00Z")
    private val alice = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"), Pseudonym("Alice"), now)
    private val account = UserId("11111111-1111-1111-1111-111111111111")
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

    private fun Race.finish(
        player: Player,
        seconds: Long,
    ): Race =
        word.entries
            .fold(this) { race, (position, letter) -> race.write(player.playerId, puzzle.id, position, letter, now.plusSeconds(seconds))!! }
            .lock(player.playerId, puzzle.id, word, now.plusSeconds(seconds))!!

    @Test
    fun `a race is stored whole, letters, locks, ranks and finish times`() =
        runTest {
            lobbies.save(waiting)
            started()
            val position = word.keys.first()
            val written = change { finish(bob, 30).write(alice.playerId, puzzle.id, position, Letter('X'), now.plusSeconds(40)) }

            assertThat(stored()).isEqualTo(written)
            assertThat(lobbies.findById(waiting.id)).isEqualTo(written.lobby)

            val cleared = change { write(alice.playerId, puzzle.id, position, null, now.plusSeconds(50)) }
            assertThat(stored()).isEqualTo(cleared)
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
            lobbies.save(waiting)
            started()
            change { finish(alice, 30) }
            assertThat(started(puzzle.copy(id = UUID(0, 2)))).isEqualTo(stored())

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
}
