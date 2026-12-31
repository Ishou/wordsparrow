package com.bliss.game.domain

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import assertk.assertions.messageContains
import com.bliss.game.domain.Fixtures.now
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class RaceTest {
    private val word = "SOL".mapIndexed { i, char -> Position(0, i + 1) to Letter(char) }.toMap()
    private val puzzle =
        Fixtures.puzzle().copy(cells = listOf(BlockCell(Position(0, 0))) + word.map { (position, letter) -> LetterCell(position, letter) })
    private val alice = Fixtures.player()
    private val bob = Player(Fixtures.sessionB, Pseudonym("Bob"), now.plusSeconds(1), Fixtures.userB, seat = 1)
    private val carol = Player(SessionId("0190e3b3-2d56-7e3f-8a4b-c1d2e3f4a5b6"), Pseudonym("Carol"), now.plusSeconds(2), seat = 2)
    private val both = setOf(alice.playerId, bob.playerId)
    private val waiting = Race(lobby(alice, bob))
    private val racing = waiting.start(puzzle, both, at(-3))!!

    private fun at(seconds: Long): Instant = now.plusSeconds(60 + seconds)

    private fun lobby(vararg players: Player): Lobby =
        Fixtures.lobby(players = players.associateBy { it.sessionId }).copy(mode = LobbyMode.RACE)

    private fun Lobby.with(player: Player): Lobby = copy(players = players + (player.playerId to player))

    private fun Lobby.without(player: Player): Lobby = copy(players = players - player.playerId)

    private fun Race.write(
        player: Player,
        position: Position,
        letter: Letter?,
        at: Instant,
    ): Race? = write(player.playerId, puzzle.id, position, letter, at)

    private fun Race.lock(
        player: Player,
        correct: Map<Position, Letter>,
        at: Instant,
    ): Race? = lock(player.playerId, puzzle.id, correct, at)

    private fun Race.finish(
        player: Player,
        seconds: Long,
    ): Race =
        word.entries
            .fold(this) { race, (position, letter) -> race.write(player, position, letter, at(seconds - 1))!! }
            .lock(player, word, at(seconds))!!

    private fun Race.giveUp(player: Player): Race? = giveUp(player.playerId, puzzle.id, at(25))

    private fun Race.ranks(): List<Pair<String, Int?>> = standings(both).map { it.player.pseudonym.value to it.finish?.rank }

    private fun Race.grid(player: Player): RaceGrid = grids.getValue(player.playerId)

    @Test
    fun `a race needs a lobby in race mode, which is never the default, and no grid before the start`() {
        assertThat(Fixtures.lobby().mode).isEqualTo(LobbyMode.TOGETHER)
        assertFailure { Race(Fixtures.lobby()) }.messageContains("RACE mode")
        assertFailure { Race(waiting.lobby, racing.grids) }.messageContains("not started")
        assertFailure { RaceFinish(0, now) }.messageContains("at least 1")
    }

    @Test
    fun `starting gives an empty grid to each racer, three seconds before the race begins`() {
        val race = Race(lobby(alice, bob, carol)).start(puzzle, both, at(-3))!!

        assertThat(race.grids).isEqualTo(mapOf(alice.playerId to RaceGrid(alice), bob.playerId to RaceGrid(bob)))
        assertThat(race.lobby.state).isEqualTo(LobbyLifecycleState.IN_PROGRESS)
        assertThat(race.lobby.game).isEqualTo(GameSession(puzzle, emptyMap(), at(0), completedAt = null))
        assertThat(race.lobby.lastActivityAt).isEqualTo(at(-3))
    }

    @Test
    fun `starting needs two racers who hold a seat`() {
        assertThat(waiting.start(puzzle, setOf(alice.playerId), at(0))).isNull()
        assertThat(waiting.start(puzzle, setOf(alice.playerId, carol.playerId), at(0))).isNull()
    }

    @Test
    fun `the next race starts at any time and forgets grids and ranks, but must name a race that nobody has won`() {
        val next = puzzle.copy(id = UUID(0, 2))
        val expected = waiting.start(next, both, at(20))
        val won = racing.finish(alice, 10)

        assertThat(racing.giveUp(bob)!!.start(next, both, at(20), ended = puzzle.id)).isEqualTo(expected)
        assertThat(won.start(next, both, at(20), ended = puzzle.id)).isEqualTo(expected)
        assertThat(won.start(next, both, at(20))).isEqualTo(expected)
        assertThat(racing.start(next, both, at(20))).isNull()
        assertThat(racing.start(next, both, at(20), ended = next.id)).isNull()
        assertThat(won.start(next, both, at(20), ended = next.id)).isNull()
        assertThat(racing.start(next, setOf(alice.playerId), at(20), ended = puzzle.id)).isNull()
    }

    @Test
    fun `giving up is final, keeps the grid as it is and leaves the others playing`() {
        val (position, letter) = word.entries.first()
        val written = racing.write(alice, position, letter, at(1))!!
        val gone = written.giveUp(alice)!!

        assertThat(gone).isEqualTo(
            written.copy(
                lobby = written.lobby.copy(lastActivityAt = at(25)),
                grids = written.grids + (alice.playerId to written.grid(alice).copy(gaveUp = true)),
            ),
        )
        assertThat(gone.standings(both).map { it.gaveUp to it.playing }).containsExactly(true to false, false to true)
        assertThat(gone.write(alice, position, null, at(26))).isNull()
        assertThat(gone.lock(alice, word, at(26))).isNull()
        assertThat(gone.giveUp(alice)).isNull()
        assertThat(gone.enter(alice.playerId)).isNull()
    }

    @Test
    fun `giving up needs an unfinished grid of the race it names, won or not`() {
        val won = racing.finish(alice, 10)

        assertThat(won.giveUp(bob)!!.grid(bob).gaveUp).isTrue()
        assertThat(won.giveUp(alice)).isNull()
        assertThat(racing.giveUp(carol)).isNull()
        assertThat(racing.giveUp(alice.playerId, UUID(0, 1), at(25))).isNull()
    }

    @Test
    fun `who gives up and leaves has no grid any more, and comes back as a late player`() {
        val left = racing.giveUp(bob)!!.let { it.after(it.lobby.without(bob)) }

        assertThat(left.grids.keys).isEqualTo(setOf(alice.playerId))
        assertThat(left.after(left.lobby.with(bob)).enter(bob.playerId)!!.grid(bob)).isEqualTo(RaceGrid(bob))
    }

    @Test
    fun `a late player gets a grid once, until the race is won`() {
        val arrived = racing.after(racing.lobby.with(carol))

        assertThat(arrived.enter(carol.playerId)!!.grid(carol)).isEqualTo(RaceGrid(carol))
        assertThat(racing.enter(carol.playerId)).isNull()
        assertThat(racing.enter(alice.playerId)).isNull()
        assertThat(waiting.enter(alice.playerId)).isNull()
        assertThat(arrived.finish(alice, 1).enter(carol.playerId)).isNull()
    }

    @Test
    fun `a letter goes to its player's grid only, and counts as activity of the lobby`() {
        val position = word.keys.first()
        val written = racing.write(alice, position, Letter('X'), at(3))!!

        assertThat(written.grid(alice).entries).isEqualTo(mapOf(position to RaceLetter(Letter('X'), at(3))))
        assertThat(written.grid(bob).entries).isEmpty()
        assertThat(written.lobby).isEqualTo(racing.lobby.copy(lastActivityAt = at(3)))
        assertThat(written.write(alice, position, null, at(4))!!.grid(alice).entries).isEmpty()
    }

    @Test
    fun `a letter is refused without a grid, outside the letter cells before the race and on a locked cell`() {
        val (position, letter) = word.entries.first()
        val locked = racing.write(alice, position, letter, at(1))!!.lock(alice, mapOf(position to letter), at(2))!!

        assertThat(racing.write(carol, position, letter, at(3))).isNull()
        assertThat(racing.write(alice, Position(0, 0), letter, at(3))).isNull()
        assertThat(locked.write(alice, position, null, at(3))).isNull()
        assertThat(racing.write(alice, position, letter, at(0).minusNanos(1))).isNull()
        assertThat(locked.write(bob, position, letter, at(3))).isNotNull()
    }

    @Test
    fun `only letters still in place are locked`() {
        val (first, second) = word.keys.toList()
        val written =
            racing
                .write(alice, first, word.getValue(first), at(1))!!
                .write(alice, second, Letter('X'), at(2))!!
        val locked = written.lock(alice, word, at(3))!!

        assertThat(locked.grid(alice).locked).isEqualTo(setOf(first))
        assertThat(locked.grid(alice).finish).isNull()
        assertThat(locked.grid(bob).locked).isEmpty()
        assertThat(locked.lobby).isEqualTo(racing.lobby.copy(lastActivityAt = at(3)))
        assertThat(locked.lock(alice, word, at(4))).isNull()
        assertThat(racing.lock(alice, word, at(4))).isNull()
        assertThat(racing.lock(carol, word, at(4))).isNull()
    }

    @Test
    fun `a full but wrong grid is neither finished nor at 100`() {
        val wrong = word.keys.fold(racing) { race, position -> race.write(alice, position, Letter('X'), at(1))!! }

        assertThat(wrong.lock(alice, word, at(2))).isNull()
        assertThat(wrong.standings(both).first().percent).isEqualTo(0)
    }

    @Test
    fun `the first to finish wins, and the others go on for the next ranks`() {
        val won = racing.finish(bob, 10)

        assertThat(won.lobby.state).isEqualTo(LobbyLifecycleState.COMPLETED)
        assertThat(won.lobby.game!!.completedAt).isEqualTo(at(10))
        assertThat(won.lobby.lastActivityAt).isEqualTo(at(10))
        assertThat(won.ranks()).containsExactly("Alice" to null, "Bob" to 1)

        val over = won.finish(alice, 30)

        assertThat(over.lobby.game!!.completedAt).isEqualTo(at(10))
        assertThat(over.lobby.lastActivityAt).isEqualTo(at(30))
        assertThat(over.lobby.game!!.ranksGiven).isEqualTo(2)
        assertThat(over.grid(alice).finish).isEqualTo(RaceFinish(2, at(30)))
    }

    @Test
    fun `a rank is never given twice, even once its holder is gone`() {
        val won = racing.finish(bob, 10)

        assertThat(won.copy(grids = won.grids - bob.playerId).finish(alice, 30).ranks()).containsExactly("Alice" to 2)
    }

    @Test
    fun `nothing meant for another puzzle changes the race, and no finish comes before its beginning`() {
        val full = word.entries.fold(racing) { race, (position, letter) -> race.write(alice, position, letter, at(1))!! }

        assertThat(full.write(alice.playerId, UUID(0, 1), word.keys.first(), null, at(2))).isNull()
        assertThat(full.lock(alice.playerId, UUID(0, 1), word, at(2))).isNull()
        assertThat(full.lock(alice, word, at(-1))!!.grid(alice).finish).isEqualTo(RaceFinish(1, at(0)))
    }

    @Test
    fun `the percentage counts locked letters and is rounded down`() {
        val two =
            word.entries.take(2).fold(racing) { race, (position, letter) ->
                race.write(alice, position, letter, at(1))!!.lock(alice, mapOf(position to letter), at(1))!!
            }

        assertThat(two.standings(both).map { it.percent }).containsExactly(66, 0)
        assertThat(two.lobby.state).isEqualTo(LobbyLifecycleState.IN_PROGRESS)
        assertThat(two.finish(bob, 2).standings(both).map { it.percent }).containsExactly(66, 100)
    }

    @Test
    fun `standings follow the join order and say who is still playing`() {
        val race = Race(lobby(carol, bob, alice)).start(puzzle, both + carol.playerId, at(-3))!!.finish(bob, 5)

        assertThat(race.standings(both).map { it.player to it.playing }).containsExactly(alice to true, bob to false, carol to false)
        assertThat(waiting.standings(both)).isEmpty()
    }

    @Test
    fun `leaving takes an unfinished grid away and keeps a finished one`() {
        val won = racing.finish(alice, 10)

        assertThat(racing.after(racing.lobby.without(bob)).ranks()).containsExactly("Alice" to null)
        assertThat(won.after(won.lobby.without(bob)).ranks()).containsExactly("Alice" to 1)
        assertThat(won.after(won.lobby.without(alice)).ranks()).containsExactly("Alice" to 1, "Bob" to null)
    }

    @Test
    fun `a removal takes the grid away even finished, and the next rank stays the next`() {
        val won = racing.finish(bob, 10)
        val newCode = LobbyCode("Z9Y8X7")

        val after = won.removing(bob.playerId, newCode, at(20))
        assertThat(after.lobby).isEqualTo(won.lobby.removing(bob.playerId, newCode, at(20)))
        assertThat(after.finish(alice, 30).ranks()).containsExactly("Alice" to 2)
        assertThat(racing.removing(bob.playerId, newCode, at(20)).ranks()).containsExactly("Alice" to null)
    }

    @Test
    fun `a grid takes the name, device and seat of its player but keeps its place in the order`() {
        val back = alice.copy(pseudonym = Pseudonym("Alix"), seat = 5, joinedAt = at(50))
        val won = racing.finish(alice, 10)

        assertThat(
            won.after(won.lobby.with(back)).grid(alice),
        ).isEqualTo(won.grid(alice).copy(player = back.copy(joinedAt = alice.joinedAt)))
    }

    @Test
    fun `the grids go with their game`() {
        val won = racing.finish(alice, 10)
        val other = won.lobby.game!!.copy(puzzle = puzzle.copy(id = UUID(0, 1)))

        assertThat(won.after(won.lobby.copy(state = LobbyLifecycleState.WAITING, game = null)).grids).isEmpty()
        assertThat(won.after(won.lobby.copy(game = other)).grids).isEmpty()
        assertThat(waiting.after(waiting.lobby.with(carol))).isEqualTo(Race(lobby(alice, bob, carol)))
    }

    private fun Race.countdown(
        present: Set<PlayerId>,
        event: RaceEvent = RaceEvent.FINISH,
        current: Instant? = null,
    ): Instant? = nextStartAt(current, event, present, at(30))

    @Test
    fun `the countdown lasts ten seconds, from the moment nobody present is still playing`() {
        val won = racing.after(racing.lobby.with(carol)).enter(carol.playerId)!!.finish(alice, 10)
        val everybody = both + carol.playerId

        assertThat(won.countdown(everybody)).isNull()
        assertThat(won.finish(bob, 20).countdown(everybody)).isNull()
        assertThat(won.finish(bob, 20).countdown(both, RaceEvent.ABSENCE)).isEqualTo(at(40))
        assertThat(won.finish(bob, 20).finish(carol, 30).countdown(everybody, RaceEvent.FINISH)).isEqualTo(at(40))
        assertThat(won.finish(bob, 20).let { it.after(it.lobby.without(carol)) }.countdown(both, RaceEvent.DEPARTURE)).isEqualTo(at(40))
    }

    @Test
    fun `without its host, a race that nobody plays any more begins the countdown at an arrival`() {
        val over = racing.finish(bob, 10).let { it.after(it.lobby.with(carol)) }
        val guests = setOf(bob.playerId, carol.playerId)

        assertThat(over.countdown(guests, RaceEvent.ARRIVAL)).isEqualTo(at(40))
        assertThat(over.countdown(guests, RaceEvent.ARRIVAL, current = at(35))).isEqualTo(at(35))
        assertThat(over.countdown(setOf(bob.playerId), RaceEvent.ARRIVAL)).isNull()
        assertThat(over.finish(alice, 20).countdown(guests + alice.playerId, RaceEvent.ARRIVAL)).isNull()
        assertThat(over.after(over.lobby.relinquishOwner(at(20)).without(alice)).countdown(guests, RaceEvent.ARRIVAL)).isNull()
    }

    @Test
    fun `an arrival never begins a countdown when the host is there, and only stops it for an unfinished grid`() {
        val won = racing.finish(alice, 10)
        val withCarol = won.after(won.lobby.with(carol))
        val waitingForNext = setOf(alice.playerId, carol.playerId)

        assertThat(withCarol.countdown(waitingForNext, RaceEvent.ARRIVAL)).isNull()
        assertThat(withCarol.countdown(waitingForNext, RaceEvent.ARRIVAL, current = at(35))).isEqualTo(at(35))
        assertThat(withCarol.countdown(waitingForNext + bob.playerId, RaceEvent.ARRIVAL, current = at(35))).isNull()
        assertThat(withCarol.countdown(waitingForNext, RaceEvent.ABSENCE, current = at(35))).isEqualTo(at(35))
    }

    @Test
    fun `the countdown needs two players who hold a seat and are present`() {
        val over = racing.finish(alice, 10).finish(bob, 20)

        assertThat(over.countdown(both)).isEqualTo(at(40))
        assertThat(over.countdown(setOf(bob.playerId), RaceEvent.ABSENCE, current = at(35))).isNull()
        assertThat(over.after(over.lobby.without(bob)).countdown(both, RaceEvent.DEPARTURE)).isNull()
    }

    @Test
    fun `the countdown needs no winner, and stops when somebody still playing comes back`() {
        val oneLeft = racing.after(racing.lobby.with(carol)).enter(carol.playerId)!!.giveUp(alice)!!
        val nobody = oneLeft.giveUp(bob)!!
        val everybody = both + carol.playerId

        assertThat(oneLeft.countdown(both, RaceEvent.GIVE_UP)).isNull()
        assertThat(nobody.countdown(everybody, RaceEvent.GIVE_UP)).isNull()
        assertThat(nobody.countdown(both, RaceEvent.GIVE_UP)).isEqualTo(at(40))
        assertThat(nobody.countdown(everybody, RaceEvent.ARRIVAL, current = at(35))).isNull()
        assertThat(nobody.finish(carol, 28).ranks()).containsExactly("Alice" to null, "Bob" to null, "Carol" to 1)
    }

    @Test
    fun `there is no countdown in the waiting room or without a host`() {
        val over = racing.finish(alice, 10).finish(bob, 20)
        val hostless = over.after(over.lobby.without(alice).with(carol))
        val everybody = both + carol.playerId

        assertThat(waiting.countdown(both)).isNull()
        assertThat(hostless.countdown(everybody)).isNull()
        assertThat(Race(hostless.lobby.copy(ownerUserId = Fixtures.userA)).countdown(everybody)).isEqualTo(at(40))
    }

    @Test
    fun `a guest hosts while seated, an account even away`() {
        val byAccount = lobby(alice).copy(ownerUserId = Fixtures.userA)

        assertThat(lobby(alice).hasHost()).isTrue()
        assertThat(lobby(alice.copy(userId = Fixtures.userA)).hasHost()).isFalse()
        assertThat(byAccount.without(alice).hasHost()).isTrue()
    }
}
