package com.bliss.game.infrastructure

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.EraseSessionResult
import com.bliss.game.application.ports.IdleLobbies
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.usecases.JoinLobbyUseCase
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.time.Instant
import java.util.UUID

/** What signing in, signing out and deleting an account do to its seats, the same in every store. */
abstract class SeatMovesContract {
    protected abstract val repo: LobbyRepository

    protected abstract suspend fun <T> withConn(block: suspend (Connection) -> T): T

    private val start = Instant.parse("2026-05-11T10:00:00Z")
    private val later = start.plusSeconds(3600)
    private val account = UserId("11111111-1111-1111-1111-111111111111")
    private val phone = SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000001")
    private val laptop = SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000002")
    private val friend = SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000003")

    private val accountSeat = Player(laptop, Pseudonym("Alice"), start, userId = account, seat = 0)
    private val friendSeat = Player(friend, Pseudonym("Bob"), start.plusSeconds(1), seat = 1)
    private val guestSeat = Player(phone, Pseudonym("Marmotte"), start.plusSeconds(2), seat = 2)
    private val name = Pseudonym("Alice")

    @Test
    fun `signing in gives the guest seat, its letters and its words to the account`() =
        runTest {
            val lobby = game(friendSeat, guestSeat)
            repo.save(lobby)

            assertThat(signIn()).containsExactlyInAnyOrder(lobby.id)

            val expected = guestSeat.copy(userId = account, pseudonym = name)
            assertThat(reload(lobby)).isEqualTo(
                lobby.copy(
                    players = seats(friendSeat, expected),
                    game = lobby.game!!.copy(lockedPositions = found(friendSeat, expected)),
                ),
            )
        }

    @Test
    fun `signing in with two seats leaves one, with all that both have done`() =
        runTest {
            val lobby = game(accountSeat, friendSeat, guestSeat).copy(ownerUserId = account, ownerSessionId = laptop)
            repo.save(lobby)

            assertThat(signIn()).containsExactlyInAnyOrder(lobby.id)

            val merged = accountSeat.copy(sessionId = phone)
            assertThat(reload(lobby)).isEqualTo(
                lobby.copy(
                    players = seats(merged, friendSeat),
                    ownerSessionId = phone,
                    game =
                        lobby.game!!.copy(
                            entries = written(merged, friendSeat, merged),
                            lockedPositions = found(merged, friendSeat, merged),
                        ),
                ),
            )
        }

    @Test
    fun `a game that no account owns stays to be claimed, with one seat or two`() =
        runTest {
            val oneSeat = game(friendSeat, guestSeat).copy(ownerSessionId = phone)
            val twoSeats = game(accountSeat, friendSeat, guestSeat).copy(ownerSessionId = phone)
            val others = game(accountSeat, friendSeat, guestSeat).copy(ownerSessionId = friend)
            listOf(oneSeat, twoSeats, others).forEach { repo.save(it) }

            signIn()

            for (lobby in listOf(oneSeat, twoSeats, others)) {
                assertThat(reload(lobby).isOwnerless()).isTrue()
                assertThat(reload(lobby).hasJoined(PlayerId.of(account, phone))).isTrue()
            }
        }

    @Test
    fun `a game owned by another account stays so`() =
        runTest {
            val other = UserId("22222222-2222-2222-2222-222222222222")
            val owned = game(accountSeat, friendSeat, guestSeat).copy(ownerUserId = other, ownerSessionId = phone)
            repo.save(owned)

            signIn()

            assertThat(reload(owned).ownerUserId).isEqualTo(other)
            assertThat(reload(owned).ownerSessionId).isEqualTo(phone)
        }

    @Test
    fun `a game with two seats does not keep the others from moving`() =
        runTest {
            val both = game(accountSeat, guestSeat)
            val guestOnly = game(friendSeat, guestSeat)
            val without = game(accountSeat, friendSeat)
            listOf(both, guestOnly, without).forEach { repo.save(it) }

            assertThat(signIn()).containsExactlyInAnyOrder(both.id, guestOnly.id)
            assertThat(signIn()).isEmpty()

            assertThat(reload(without)).isEqualTo(without)
        }

    @Test
    fun `signing out leaves a second seat alone and keeps what the account has done`() =
        runTest {
            val lobby = game(accountSeat, friendSeat, guestSeat)
            repo.save(lobby)

            assertThat(withConn { repo.unbindUserSeats(it, account, Pseudonym("Renard")) }).containsExactlyInAnyOrder(lobby.id)

            assertThat(reload(lobby)).isEqualTo(lobby.withAccountSeat(accountSeat.copy(userId = null, pseudonym = Pseudonym("Renard"))))
        }

    @Test
    fun `deleting the account leaves a second seat alone and no trace of the account`() =
        runTest {
            val lobby = game(accountSeat, friendSeat, guestSeat)
            repo.save(lobby)

            assertThat(deleteAccount()).containsExactlyInAnyOrder(lobby.id)

            assertThat(reload(lobby)).isEqualTo(lobby.withAccountSeat(accountSeat.copy(userId = null, pseudonym = Pseudonym("Parti"))))
        }

    @Test
    fun `deleting the account leaves its words to nobody in the games it has left`() =
        runTest {
            val left = game(accountSeat, friendSeat).copy(players = seats(friendSeat))
            val others = game(friendSeat, guestSeat)
            listOf(left, others).forEach { repo.save(it) }

            assertThat(deleteAccount()).containsExactlyInAnyOrder(left.id)
            assertThat(deleteAccount()).isEmpty()

            assertThat(reload(left).game!!.lockedPositions).isEqualTo(
                left.game!!.lockedPositions.mapValues { (_, it) -> if (it == accountSeat.playerId) PlayerId.ANON else it },
            )
            assertThat(reload(left).game!!.entries).isEqualTo(left.game!!.entries)
            assertThat(reload(others)).isEqualTo(others)
        }

    @Test
    fun `deleting the account leaves the games it owns to the others`() =
        runTest {
            val owned = game(accountSeat, friendSeat, guestSeat).copy(ownerUserId = account, ownerSessionId = laptop)
            val finished =
                owned.copy(
                    id = LobbyId.generate(),
                    code = LobbyCode.generate(),
                    state = LobbyLifecycleState.COMPLETED,
                    game = owned.game!!.copy(completedAt = start),
                )
            listOf(owned, finished).forEach { repo.save(it) }

            assertThat(deleteAccount()).containsExactlyInAnyOrder(owned.id, finished.id)

            for (lobby in listOf(owned, finished)) {
                assertThat(reload(lobby)).isEqualTo(
                    lobby
                        .withAccountSeat(accountSeat.copy(userId = null, pseudonym = Pseudonym("Parti")))
                        .copy(ownerUserId = null, ownerSessionId = SessionId.ANON, lastActivityAt = later),
                )
            }
            assertThat(repo.findIdle(IdleLobbies.COMPLETED, later)).containsExactlyInAnyOrder(finished.id)
            assertThat(deleteAccount()).isEmpty()
        }

    @Test
    fun `deleting the account leaves to the others a game it owns without a seat`() =
        runTest {
            val lobby = game(friendSeat).copy(ownerUserId = account, ownerSessionId = laptop)
            repo.save(lobby)

            assertThat(deleteAccount()).containsExactlyInAnyOrder(lobby.id)

            assertThat(reload(lobby)).isEqualTo(
                lobby.copy(ownerUserId = null, ownerSessionId = SessionId.ANON, lastActivityAt = later),
            )
        }

    @Test
    fun `deleting the account deletes the games it owns where nobody else is left, and those only`() =
        runTest {
            val alone = game(accountSeat).copy(ownerUserId = account, ownerSessionId = laptop)
            val empty = game(accountSeat).copy(ownerUserId = account, ownerSessionId = laptop, players = emptyMap())
            val owned = game(accountSeat).copy(ownerUserId = UserId("22222222-2222-2222-2222-222222222222"))
            listOf(alone, empty, owned).forEach { repo.save(it) }

            assertThat(deleteAccount()).containsExactlyInAnyOrder(alone.id, empty.id, owned.id)

            assertThat(repo.findById(alone.id)).isNull()
            assertThat(repo.findById(empty.id)).isNull()
            assertThat(reload(owned).ownerUserId).isEqualTo(owned.ownerUserId)
        }

    @Test
    fun `an account that gave up hosting and kept its seat is not the host again once deleted`() =
        runTest {
            val given = game(accountSeat, friendSeat, guestSeat).copy(ownerSessionId = laptop)
            val others = game(accountSeat, friendSeat, guestSeat).copy(ownerSessionId = friend)
            listOf(given, others).forEach { repo.save(it) }

            deleteAccount()

            val expected = given.withAccountSeat(accountSeat.copy(userId = null, pseudonym = Pseudonym("Parti")))
            assertThat(reload(given)).isEqualTo(expected.copy(ownerSessionId = SessionId.ANON))
            assertThat(reload(others).ownerSessionId).isEqualTo(friend)
        }

    @Test
    fun `a refused account gets no seat and no lobby, and is accepted again once forgotten`() =
        runTest {
            val lobby = game(friendSeat, guestSeat)
            repo.save(lobby)
            repo.refuseAccount(account, start)
            val owned = game(friendSeat).copy(ownerUserId = account)

            assertFailure {
                repo.mutate(
                    lobby.id,
                ) { it.copy(players = seats(accountSeat, friendSeat)) }
            }.isInstanceOf<AccountDeletedException>()
            assertFailure { repo.save(owned) }.isInstanceOf<AccountDeletedException>()
            assertFailure { signIn() }.isInstanceOf<AccountDeletedException>()
            assertThat(reload(lobby)).isEqualTo(lobby)
            assertThat(repo.findById(owned.id)).isNull()

            assertThat(repo.forgetRefusedAccounts(start)).isEqualTo(0)
            assertThat(repo.forgetRefusedAccounts(later)).isEqualTo(1)
            assertThat(signIn()).containsExactlyInAnyOrder(lobby.id)
        }

    @Test
    fun `a word found by a refused account is kept without its name`() =
        runTest {
            val lobby = game(friendSeat, guestSeat)
            repo.save(lobby)
            repo.refuseAccount(account, start)
            val word = Position(0, 4)

            repo.mutate(lobby.id) {
                it.copy(
                    game =
                        it.game!!.copy(
                            lockedPositions =
                                found(friendSeat, guestSeat) + (word to accountSeat.playerId),
                        ),
                )
            }

            assertThat(reload(lobby).game!!.lockedPositions).isEqualTo(found(friendSeat, guestSeat) + (word to PlayerId.ANON))
        }

    @Test
    fun `a seat the account still has does not stop the game until it is given up`() =
        runTest {
            val lobby = game(accountSeat, friendSeat)
            repo.save(lobby)
            repo.refuseAccount(account, start)

            repo.mutate(lobby.id) { it.copy(lastActivityAt = later) }
            deleteAccount()

            assertThat(reload(lobby).players.values.mapNotNull { it.userId }).isEmpty()
        }

    @Test
    fun `whoever joins from the device of an account, guest or other account, leaves it its seat and its letters`() =
        runTest {
            val other = UserId("22222222-2222-2222-2222-222222222222")
            for ((joining, seated) in listOf(null to false, other to false, other to true)) {
                val otherSeat = Player(phone, Pseudonym("Zoé"), start, userId = other, seat = 2)
                val lobby =
                    game(*listOfNotNull(accountSeat, friendSeat, otherSeat.takeIf { seated }).toTypedArray())
                        .copy(ownerUserId = account, ownerSessionId = laptop)
                repo.save(lobby)

                assertThat(join(lobby, laptop, joining)).isInstanceOf<UseCaseOutcome.Success<Lobby>>()

                val after = reload(lobby)
                val account = after.players.getValue(accountSeat.playerId)
                assertThat(after.players.getValue(PlayerId.of(joining, laptop)).sessionId).isEqualTo(laptop)
                assertThat(account).isEqualTo(accountSeat.copy(sessionId = account.sessionId))
                assertThat(account.sessionId).isNotEqualTo(laptop)
                assertThat(after.ownerSessionId).isEqualTo(account.sessionId)
                val authors = listOfNotNull(account.sessionId, friend, laptop.takeIf { seated })
                assertThat(
                    after.game!!
                        .entries
                        .toSortedMap(compareBy { it.column })
                        .values
                        .map { it.sessionId },
                ).isEqualTo(authors)
                assertThat(after.game!!.lockedPositions).isEqualTo(lobby.game!!.lockedPositions)

                withConn { repo.rebindAnonSeats(it, laptop, this@SeatMovesContract.account, name) }
                assertThat(join(lobby, laptop, this@SeatMovesContract.account)).isInstanceOf<UseCaseOutcome.Success<Lobby>>()
                assertThat(reload(lobby).ownerSessionId).isEqualTo(laptop)
            }
        }

    @Test
    fun `an account that hosted last is the last host no more once somebody joins from its device`() =
        runTest {
            val given = game(accountSeat, friendSeat).copy(ownerSessionId = laptop)
            val others = game(accountSeat, friendSeat).copy(ownerSessionId = friend)
            listOf(given, others).forEach { repo.save(it) }

            assertThat(join(given, laptop, null, code = null)).isEqualTo(UseCaseOutcome.Failure(UseCaseError.WrongCode))
            assertThat(reload(given)).isEqualTo(given)

            listOf(given, others).forEach { assertThat(join(it, laptop, null)).isInstanceOf<UseCaseOutcome.Success<Lobby>>() }
            assertThat(reload(given).ownerSessionId).isEqualTo(SessionId.ANON)
            assertThat(reload(given).hasHost()).isEqualTo(false)
            assertThat(reload(others).ownerSessionId).isEqualTo(friend)
        }

    @Test
    fun `signing in to one game leaves the others as they are`() =
        runTest {
            val (one, other) = listOf(game(friendSeat, guestSeat), game(friendSeat, guestSeat)).onEach { repo.save(it) }

            assertThat(withConn { repo.rebindAnonSeats(it, phone, account, name, only = one.id) }).containsExactlyInAnyOrder(one.id)

            assertThat(reload(one).hasJoined(accountSeat.playerId)).isTrue()
            assertThat(reload(other)).isEqualTo(other)
        }

    @Test
    fun `the reserved session finds no game`() =
        runTest {
            val lobby = game(friendSeat, guestSeat)
            repo.save(lobby)

            assertThat(repo.findBySessionId(SessionId.ANON)).isEmpty()
            assertThat(repo.findBySessionId(friend).map { it.id }).containsExactlyInAnyOrder(lobby.id)
        }

    @Test
    fun `erasing a guest who has left takes their name off their letters and words and nothing else`() =
        runTest {
            val lobby = game(accountSeat, friendSeat, guestSeat).copy(ownerUserId = account, players = seats(accountSeat, friendSeat))
            repo.save(lobby)

            assertThat(repo.eraseSession(phone, userId = null)).isEqualTo(EraseSessionResult(0, 0, 0, anonymisedEntries = 1))

            assertThat(reload(lobby)).isEqualTo(lobby.without(phone, guestSeat.playerId))
            assertThat(repo.eraseSession(phone, userId = null)).isEqualTo(EraseSessionResult.Empty)
        }

    @Test
    fun `erasing the last host of a lobby who has left takes their name off it`() =
        runTest {
            val lobby = game(friendSeat).copy(ownerSessionId = phone)
            repo.save(lobby)

            assertThat(repo.eraseSession(phone, userId = null).vacatedLobbies).isEqualTo(1)

            assertThat(reload(lobby)).isEqualTo(lobby.copy(ownerSessionId = SessionId.ANON))
        }

    @Test
    fun `erasing the session of an account needs the account while it holds a seat`() =
        runTest {
            val lobby = game(accountSeat, friendSeat).copy(ownerSessionId = laptop)
            repo.save(lobby)

            assertThat(repo.eraseSession(laptop, userId = null)).isEqualTo(EraseSessionResult.Empty)

            assertThat(reload(lobby)).isEqualTo(lobby)
        }

    @Test
    fun `an account keeps the game it owns and has left`() =
        runTest {
            val lobby = game(accountSeat).copy(ownerUserId = account, ownerSessionId = laptop, players = emptyMap())
            repo.save(lobby)

            assertThat(repo.eraseSession(laptop, account).anonymisedEntries).isEqualTo(1)

            assertThat(reload(lobby)).isEqualTo(lobby.without(laptop, accountSeat.playerId))
        }

    @Test
    fun `an account seated from another device keeps its words when a left session is erased`() =
        runTest {
            val lobby = game(accountSeat, guestSeat).copy(players = seats(accountSeat))
            repo.save(lobby)

            assertThat(repo.eraseSession(phone, account).anonymisedEntries).isEqualTo(1)

            assertThat(reload(lobby)).isEqualTo(lobby.without(phone, guestSeat.playerId))
        }

    @Test
    fun `erasing a seated player leaves their letters and words to nobody`() =
        runTest {
            val lobby = game(guestSeat, accountSeat, friendSeat).copy(ownerUserId = account, ownerSessionId = laptop)
            repo.save(lobby)

            assertThat(repo.eraseSession(phone, userId = null).removedPlayerships).isEqualTo(1)
            val withoutGuest = lobby.without(phone, guestSeat.playerId).copy(players = seats(accountSeat, friendSeat))
            assertThat(reload(lobby)).isEqualTo(withoutGuest)

            assertThat(repo.eraseSession(laptop, account).vacatedLobbies).isEqualTo(1)
            assertThat(reload(lobby)).isEqualTo(
                withoutGuest
                    .without(laptop, accountSeat.playerId)
                    .copy(players = seats(friendSeat), ownerUserId = null, ownerSessionId = SessionId.ANON),
            )
        }

    private fun Lobby.without(
        author: SessionId,
        finder: PlayerId,
    ) = copy(
        game =
            game!!.copy(
                entries = game!!.entries.mapValues { (_, it) -> if (it.sessionId == author) it.copy(sessionId = SessionId.ANON) else it },
                lockedPositions = game!!.lockedPositions.mapValues { (_, it) -> if (it == finder) PlayerId.ANON else it },
            ),
    )

    private suspend fun deleteAccount(): Set<LobbyId> = withConn { repo.anonymizeUserSeats(it, account, Pseudonym("Parti"), later) }

    private suspend fun signIn(): Set<LobbyId> = withConn { repo.rebindAnonSeats(it, phone, account, name) }

    private suspend fun join(
        lobby: Lobby,
        session: SessionId,
        joining: UserId?,
        code: String? = lobby.code.value,
    ) = JoinLobbyUseCase(repo, at(later))(lobby.id, session, Pseudonym("Zoé"), code, joining)

    private fun at(now: Instant) =
        object : Clock {
            override fun now() = now
        }

    private suspend fun reload(lobby: Lobby): Lobby = repo.findById(lobby.id)!!

    private fun Lobby.withAccountSeat(seat: Player) =
        copy(
            players = seats(seat, friendSeat, guestSeat),
            game = game!!.copy(lockedPositions = found(seat, friendSeat, guestSeat)),
        )

    private fun seats(vararg players: Player): Map<PlayerId, Player> = players.associateBy { it.playerId }

    // Player number n has written, then found, the cell of column n.
    private fun written(vararg players: Player): Map<Position, CellEntry> =
        players.withIndex().associate { (column, player) -> Position(0, column) to CellEntry(player.sessionId, Letter('A'), start) }

    private fun found(vararg players: Player): Map<Position, PlayerId> =
        players.withIndex().associate { (column, player) -> Position(0, column) to player.playerId }

    private fun game(vararg players: Player): Lobby =
        Lobby(
            id = LobbyId.generate(),
            ownerSessionId = SessionId.ANON,
            players = seats(*players),
            state = LobbyLifecycleState.IN_PROGRESS,
            gridConfig = GridConfig(5, 5),
            game =
                GameSession(
                    puzzle = GamePuzzle(UUID.randomUUID(), "Grille", "fr", 5, 5, emptyList(), emptyList(), start),
                    entries = written(*players),
                    startedAt = start,
                    completedAt = null,
                    lockedPositions = found(*players),
                ),
            lastActivityAt = start,
            code = LobbyCode.generate(),
        )
}
