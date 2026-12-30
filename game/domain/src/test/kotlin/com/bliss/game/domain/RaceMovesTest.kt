package com.bliss.game.domain

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.domain.Fixtures.now
import org.junit.jupiter.api.Test

class RaceMovesTest {
    private val later = now.plusSeconds(3600)
    private val phone = Fixtures.sessionB
    private val laptop = SessionId("0190e3b3-2d56-7e3f-8a4b-c1d2e3f4a5b6")
    private val account = Fixtures.userB
    private val name = Pseudonym("Bob")
    private val friend = Fixtures.player()
    private val guestSeat = Player(phone, Pseudonym("Renard"), now.plusSeconds(1), seat = 1)
    private val accountSeat = Player(laptop, name, now.plusSeconds(2), account, seat = 2)
    private val out = accountSeat.copy(userId = null, pseudonym = guestSeat.pseudonym)
    private val signedInGuest = guestSeat.copy(userId = account, pseudonym = name)
    private val cells = listOf(Position(0, 3), Position(0, 4))

    private fun Player.grid(
        rank: Int? = null,
        locked: Int = 0,
    ) = RaceGrid(this, locked = cells.take(locked).toSet(), finish = rank?.let { RaceFinish(it, now) })

    private fun race(
        seats: List<Player>,
        vararg grids: RaceGrid,
    ) = Race(
        Fixtures
            .lobby(LobbyLifecycleState.COMPLETED, (seats + friend).associateBy { it.sessionId }, Fixtures.gameSession(completedAt = now))
            .copy(mode = LobbyMode.RACE),
        (grids.toList() + RaceGrid(friend)).associateBy { it.player.playerId },
    )

    private fun Race.signIn(): Race? = signedIn(phone, account, name)

    private fun Race.signOut(proved: SessionId): Race? = signedOut(account, guestSeat.pseudonym) { it == proved }

    @Test
    fun `signing in moves the seat and the grid together, letters, locks and rank`() {
        val grid = guestSeat.grid(rank = 1, locked = 2).copy(entries = mapOf(cells[0] to RaceLetter(Letter('P'), now)))

        assertThat(race(listOf(guestSeat), grid).signIn()).isEqualTo(race(listOf(signedInGuest), grid.copy(player = signedInGuest)))
    }

    @Test
    fun `signing in moves the grid of a guest who has left, and gives none to a seat without one`() {
        assertThat(race(emptyList(), guestSeat.grid(1)).signIn()).isEqualTo(race(emptyList(), signedInGuest.grid(1)))
        assertThat(race(listOf(guestSeat)).signIn()).isEqualTo(race(listOf(signedInGuest)))
        assertThat(race(emptyList()).signIn()).isNull()
    }

    @Test
    fun `of two grids of one player the finished one stays, the best rank first, then the one not given up, then the most words`() {
        fun kept(
            guest: RaceGrid,
            other: RaceGrid,
        ): RaceGrid = race(listOf(accountSeat, guestSeat), guest, other).signIn()!!.grids.getValue(PlayerId(account.value))

        // The seat of the account wins (its place and colour), the grid keeps the arrival of the player who filled it.
        val seat = accountSeat.copy(sessionId = phone)
        val asGuest = seat.copy(joinedAt = guestSeat.joinedAt)
        assertThat(kept(guestSeat.grid(locked = 1), accountSeat.grid(rank = 3))).isEqualTo(seat.grid(rank = 3))
        assertThat(kept(guestSeat.grid().copy(gaveUp = true), accountSeat.grid(rank = 1))).isEqualTo(seat.grid(rank = 1))
        assertThat(kept(guestSeat.grid(rank = 3), accountSeat.grid(locked = 1))).isEqualTo(asGuest.grid(rank = 3))
        assertThat(kept(guestSeat.grid(rank = 2), accountSeat.grid(rank = 1))).isEqualTo(seat.grid(rank = 1))
        assertThat(kept(guestSeat.grid(rank = 1), accountSeat.grid(rank = 2))).isEqualTo(asGuest.grid(rank = 1))
        assertThat(kept(guestSeat.grid(locked = 1), accountSeat.grid(locked = 2).copy(gaveUp = true))).isEqualTo(asGuest.grid(locked = 1))
        assertThat(kept(guestSeat.grid(locked = 1), accountSeat.grid(locked = 2))).isEqualTo(seat.grid(locked = 2))
        assertThat(kept(guestSeat.grid(locked = 2), accountSeat.grid(locked = 1))).isEqualTo(asGuest.grid(locked = 2))
    }

    @Test
    fun `the grid that stays follows the device that signs in, even once the player has left`() {
        assertThat(race(emptyList(), guestSeat.grid(rank = 2), accountSeat.grid(rank = 1)).signIn())
            .isEqualTo(race(emptyList(), accountSeat.copy(sessionId = phone).grid(rank = 1)))
    }

    @Test
    fun `a guest still playing who signs in to an account that has finished and left has finished`() {
        val next = race(listOf(guestSeat), guestSeat.grid(locked = 1), accountSeat.grid(rank = 1)).signIn()!!

        assertThat(next.grids - friend.playerId).isEqualTo(
            mapOf(PlayerId(account.value) to signedInGuest.copy(joinedAt = accountSeat.joinedAt).grid(rank = 1)),
        )
        assertThat(next.lobby.players - friend.playerId).isEqualTo(mapOf(signedInGuest.playerId to signedInGuest))
    }

    @Test
    fun `signing out gives the grid back to the session that proved itself, seated or not`() {
        assertThat(race(listOf(accountSeat), accountSeat.grid(1)).signOut(laptop)).isEqualTo(race(listOf(out), out.grid(1)))
        assertThat(race(emptyList(), accountSeat.grid(1)).signOut(laptop)).isEqualTo(race(emptyList(), out.grid(1)))
        assertThat(race(listOf(guestSeat), guestSeat.grid(1)).signOut(laptop)).isNull()
    }

    @Test
    fun `without a remembered secret, signing out keeps the seat and takes the grid away`() {
        assertThat(race(listOf(accountSeat), accountSeat.grid(1)).signOut(phone)).isEqualTo(race(listOf(out)))
    }

    @Test
    fun `deleting the account takes its grid away, finished or not, and leaves the ranks of the others`() {
        val second = guestSeat.grid(rank = 2)

        assertThat(
            race(listOf(accountSeat), accountSeat.grid(1), second).accountDeleted(account, guestSeat.pseudonym, later),
        ).isEqualTo(race(listOf(out), second))
        assertThat(race(emptyList(), accountSeat.grid(1)).accountDeleted(account, guestSeat.pseudonym, later)).isEqualTo(race(emptyList()))
        assertThat(race(listOf(guestSeat), second).accountDeleted(account, guestSeat.pseudonym, later)).isNull()
    }

    @Test
    fun `deleting the account leaves the races it owns to the others, and empties those without any`() {
        fun Race.owned() = copy(lobby = lobby.copy(ownerUserId = account, ownerSessionId = laptop))
        val released = race(listOf(out)).let { it.copy(lobby = it.lobby.copy(ownerSessionId = SessionId.ANON, lastActivityAt = later)) }

        assertThat(race(listOf(accountSeat), accountSeat.grid(1)).owned().accountDeleted(account, guestSeat.pseudonym, later))
            .isEqualTo(released)

        val alone = race(listOf(accountSeat), accountSeat.grid(1)).owned()
        val left = alone.copy(lobby = alone.lobby.copy(players = alone.lobby.players - friend.playerId))
        assertThat(left.accountDeleted(account, guestSeat.pseudonym, later)!!.lobby.isDefunct()).isTrue()
    }
}
