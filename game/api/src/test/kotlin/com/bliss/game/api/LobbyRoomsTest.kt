package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.endsWith
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.carol
import com.bliss.game.api.RaceSamples.finishes
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.puzzleId
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.PuzzleFetchException
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.usecases.RemovePlayerUseCase
import com.bliss.game.application.usecases.ReturnToSalonUseCase
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.utils.io.InternalAPI
import io.ktor.websocket.CloseReason
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class, InternalAPI::class)
class LobbyRoomsTest {
    private class Fixture(
        val test: TestScope,
    ) {
        val clock =
            object : Clock {
                override fun now() = at.plusMillis(test.testScheduler.currentTime)
            }
        val repo = InMemoryLobbyRepository()
        val sessions = SessionManager()
        var fetch: suspend () -> GamePuzzle = { RaceSamples.puzzle(UUID.randomUUID()) }
        private val puzzles =
            object : PuzzleProvider {
                override suspend fun fetch(
                    width: Int,
                    height: Int,
                    ownerSessionId: SessionId,
                ): GamePuzzle = fetch()
            }
        val startRace = StartRaceUseCase(repo, puzzles, clock)
        val rooms = LobbyRooms(repo, repo, sessions, startRace, clock, test.backgroundScope)

        fun connect(
            player: Player?,
            proved: Boolean = true,
        ) = RecordingSocket().also { socket ->
            sessions.register(lobbyId, socket)
            player?.userId?.let { sessions.bindUserId(lobbyId, socket, it) }
            player?.let { sessions.bindSession(lobbyId, socket, it.sessionId.value, proved) }
        }

        fun lose(
            socket: RecordingSocket,
            player: Player,
            proved: Boolean = true,
        ) = rooms.lost(lobbyId, Recipient(player.playerId, player.sessionId, proved)).also { sessions.unregister(lobbyId, socket) }

        suspend fun endGrace(
            player: Player,
            loss: Any,
            proved: Boolean = true,
        ) = rooms.absent(lobbyId, Recipient(player.playerId, player.sessionId, proved), loss)

        suspend fun change(rule: (Race) -> Race) = repo.mutateRace(lobbyId, rule)!!

        suspend fun giveUp(player: Player) {
            change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            rooms.changed(lobbyId, RaceEvent.GIVE_UP)
        }

        suspend fun remove(player: Player) =
            RemovePlayerUseCase(repo, repo, clock).let { remove ->
                rooms.removalTurn(lobbyId) { remove(lobbyId, alice.sessionId, alice.userId, player.playerId) }
            }

        suspend fun puzzle() = repo.findRace(lobbyId)!!.puzzleId()
    }

    private fun racing(
        vararg players: Player = arrayOf(alice, bob),
        block: suspend Fixture.() -> Unit,
    ) = runTest {
        Fixture(this).run {
            repo.save(RaceSamples.waiting(*players))
            change { it.start(RaceSamples.puzzle(), it.lobby.players.keys, at.minusSeconds(3))!! }
            // The server has been there since before the race.
            change { it.copy(lobby = it.lobby.copy(lastActivityAt = at)) }
            block()
        }
    }

    private fun waiting(block: suspend Fixture.() -> Unit) =
        runTest {
            Fixture(this).run {
                repo.save(RaceSamples.waiting(alice, bob))
                block()
            }
        }

    private val JsonObject.game get() = getValue("game").jsonObject

    private fun JsonObject.letters() =
        game.getValue("entries").jsonArray.map {
            it.jsonObject
                .getValue("letter")
                .jsonPrimitive.content
        }

    private fun proved(player: Player) = Recipient(player.playerId, player.sessionId, proved = true)

    private fun JsonObject.absent() =
        getValue("players")
            .jsonArray
            .map { it.jsonObject }
            .filter { "absent" in it }
            .map { it.getValue("pseudonym").jsonPrimitive.content }

    private fun JsonObject.nextStartAt() = (this["race"] ?: game["race"])!!.jsonObject.getValue("nextStartAt")

    private fun List<JsonObject>.countsDown() = last().nextStartAt() != JsonNull

    @Test
    fun `a snapshot shows its own grid to a connection that has proved it, and to no other`() =
        racing {
            val bobs = connect(bob)
            val unproved = connect(bob, proved = false)
            val alices = connect(alice)
            val stranger = connect(null)
            change { it.writes(bob) }

            rooms.snapshot(lobbyId)
            rooms.snapshotTo(lobbyId, bobs)

            assertThat(bobs.received().map { it.letters() }).containsExactly(listOf("P", "A"), listOf("P", "A"))
            for (other in listOf(unproved, alices, stranger)) assertThat(other.received().single().letters()).isEmpty()
        }

    @Test
    fun `a snapshot carries the code for whoever holds a seat, in a race as in a shared game`() =
        racing {
            val seated = listOf(connect(alice), connect(bob, proved = false))
            val others = listOf(connect(carol), connect(null))
            for (mode in LobbyMode.entries) {
                repo.mutate(lobbyId) { it.copy(mode = mode) }
                rooms.snapshot(lobbyId)
                rooms.snapshotTo(lobbyId, seated.last())
                rooms.snapshotTo(lobbyId, others.last())

                assertThat(
                    seated.flatMap { it.received() }.map { it["code"]?.jsonPrimitive?.content }.toSet(),
                ).isEqualTo(setOf<String?>("A2B3C4"))
                assertThat(others.flatMap { it.received() }.filter { "code" in it }).isEmpty()
            }
        }

    @Test
    fun `every connection of a player who has no seat any more is told so and closed, without the new code`() =
        racing(alice, bob, carol) {
            for (mode in LobbyMode.entries) {
                repo.mutate(lobbyId) { it.copy(mode = mode, players = RaceSamples.waiting(alice, bob, carol).players) }
                val gone = listOf(connect(bob), connect(bob, proved = false))
                val others = listOf(connect(alice), connect(carol), connect(null))
                repo.mutate(lobbyId) { it.copy(players = it.players - bob.playerId, code = LobbyCode("Z9Y8X7")) }
                rooms.snapshot(lobbyId)
                rooms.snapshot(lobbyId)
                test.runCurrent()

                for (socket in gone) {
                    val told = socket.received()
                    assertThat(told.map { it.type }).containsExactly("seatGone", "error")
                    assertThat(
                        told
                            .last()
                            .getValue("errorType")
                            .jsonPrimitive.content,
                    ).endsWith("/wrong-code")
                    assertThat(socket.closed?.knownReason).isEqualTo(CloseReason.Codes.NORMAL)
                }
                for (socket in others) {
                    assertThat(socket.received().map { it.type }).containsExactly("lobbyState", "lobbyState")
                    assertThat(socket.closed).isNull()
                }
            }
        }

    @Test
    fun `a removal tells the others who left, the new code and the new standings, in this order`() =
        racing(alice, bob, carol) {
            val (alices, bobs) = connect(alice) to connect(bob)
            connect(carol)
            remove(bob)

            assertThat(bobs.received().map { it.type }).containsExactly("seatGone", "error")
            val (left, lobby, race) = alices.received().also { assertThat(it).hasSize(3) }
            assertThat(left.type).isEqualTo("playerLeft")
            assertThat(lobby.getValue("code").jsonPrimitive.content).isEqualTo(repo.findById(lobbyId)!!.code.value)
            assertThat(race.type).isEqualTo("raceState")
            assertThat(race["race"]!!.jsonObject.getValue("standings").jsonArray).hasSize(2)
        }

    @Test
    fun `removing the last one still playing begins the countdown, unless one player is left`() =
        racing(alice, bob, carol) {
            val alices = connect(alice)
            connect(bob)
            connect(carol)
            change { it.finishes(alice) }
            rooms.changed(lobbyId, RaceEvent.FINISH)
            giveUp(carol)
            assertThat(alices.received().countsDown()).isEqualTo(false)

            remove(bob)
            assertThat(alices.received().countsDown()).isEqualTo(true)
            remove(carol)
            assertThat(alices.received().countsDown()).isEqualTo(false)
        }

    @Test
    fun `a removal on one server holds on the other, which has not heard of it`() =
        racing {
            val elsewhere = Fixture(test)
            val here = LobbyRooms(repo, repo, elsewhere.sessions, startRace, clock, test.backgroundScope)
            val bobs = elsewhere.connect(bob)
            here.joined(lobbyId, bobs)
            remove(bob)
            assertThat(bobs.received().map { it.type }).containsExactly("lobbyState")

            val carols = elsewhere.connect(null)
            here.joined(lobbyId, carols)
            assertThat(bobs.received().map { it.type }).containsExactly("seatGone", "error")
        }

    @Test
    fun `a connection whose seat went before its own snapshot receives nothing after the goodbye`() =
        racing {
            val carols = connect(carol)
            rooms.snapshotTo(lobbyId, carols)
            assertThat(carols.received().map { it.type }).containsExactly("seatGone", "error")
        }

    @Test
    fun `a seat taken away by the former server closes its connections here within the first minute`() =
        racing {
            val (alices, bobs) = connect(alice) to connect(bob)
            rooms.joined(lobbyId, alices)
            listOf(alices, bobs).forEach { it.received() }
            repo.mutate(lobbyId) { it.copy(players = it.players - bob.playerId) }

            test.advanceTimeBy(59.seconds)
            assertThat(bobs.received()).isEmpty()
            test.advanceTimeBy(2.seconds)
            assertThat(bobs.received().map { it.type }).containsExactly("seatGone", "error")
            assertThat(bobs.closed).isNotNull()
            assertThat(alices.closed).isNull()
        }

    @Test
    fun `nobody learns which cell another looks at in a race`() =
        racing {
            sessions.recordPresence(lobbyId, bob.sessionId.value, PresencePosition(0, 1, "across"))
            val socket = connect(bob)
            rooms.snapshot(lobbyId)
            sessions.recordPresence(lobbyId, bob.sessionId.value, PresencePosition(0, 2, "across"))
            sessions.broadcastPresence(lobbyId, bob.sessionId.value, PresencePosition(0, 2, "across"))
            rooms.snapshot(lobbyId)

            val (first, focus, second) = socket.received()
            assertThat(focus.getValue("row")).isEqualTo(JsonNull)
            assertThat(focus.getValue("direction")).isEqualTo(JsonNull)
            for (snapshot in listOf(first, second)) {
                val here =
                    snapshot.game
                        .getValue("presence")
                        .jsonArray
                        .single()
                        .jsonObject
                assertThat(here.getValue("row")).isEqualTo(JsonNull)
            }

            repo.mutate(lobbyId) { it.copy(mode = LobbyMode.TOGETHER) }
            rooms.snapshot(lobbyId)
            assertThat(sessions.getPresence(lobbyId).values.single()).isEqualTo(PresencePosition(null, null, null))
        }

    @Test
    fun `frames of one lobby are read and sent one at a time`() =
        racing {
            val socket = connect(bob)
            val starting =
                test.launch {
                    startRace.byHost(
                        lobbyId,
                        alice.sessionId,
                        alice.userId,
                        puzzle(),
                        rooms.startTurn(lobbyId),
                    ) { setOf(alice.playerId, bob.playerId) }
                }
            val telling = List(5) { test.launch { rooms.changed(lobbyId) } }
            (telling + starting).forEach { it.join() }

            val frames = socket.received()
            val started = frames.indexOfFirst { it.type == "gameStarted" }
            assertThat(frames[started + 1].type).isEqualTo("raceState")
            assertThat(frames).hasSize(7)
        }

    @Test
    fun `the racers are known at once, even while a connection arrives and a frame goes out`() =
        racing {
            connect(alice)
            val arriving = CountDownLatch(1)
            val go = CountDownLatch(1)
            // Its hash is asked for while the lobby's connections are locked.
            val arrival =
                object : DefaultWebSocketServerSession by RecordingSocket() {
                    override fun hashCode(): Int {
                        arriving.countDown()
                        go.await(5, TimeUnit.SECONDS)
                        return 1
                    }
                }
            connect(bob).slow = 1.seconds
            test.launch { rooms.changed(lobbyId) }
            test.runCurrent()
            val registering = thread { sessions.register(lobbyId, arrival) }
            assertThat(arriving.await(5, TimeUnit.SECONDS)).isEqualTo(true)

            try {
                val racers = CompletableFuture.supplyAsync { rooms.racers(lobbyId) }.get(2, TimeUnit.SECONDS)
                assertThat(racers).isEqualTo(setOf(alice.playerId, bob.playerId))
            } finally {
                go.countDown()
                registering.join()
            }
        }

    @Test
    fun `a slow frame is never overtaken by a newer one`() =
        racing {
            val socket = connect(bob)
            socket.slow = 1.seconds
            val telling = test.launch { rooms.changed(lobbyId) }
            test.runCurrent()
            change { it.writes(bob).giveUp(bob.playerId, it.puzzleId(), at)!! }
            rooms.snapshot(lobbyId)
            telling.join()

            assertThat(socket.received().map { it.type }).containsExactly("raceState", "lobbyState")
        }

    @Test
    fun `the next race starts 10 seconds after nobody plays, won or not`() =
        racing {
            val socket = connect(bob)
            connect(alice)
            val first = puzzle()
            giveUp(alice)
            assertThat(socket.received().countsDown()).isEqualTo(false)
            giveUp(bob)
            assertThat(
                socket
                    .received()
                    .last()
                    .nextStartAt()
                    .jsonPrimitive.content,
            ).isEqualTo(clock.now().plusSeconds(10).toString())

            test.advanceTimeBy(9_999)
            assertThat(puzzle()).isEqualTo(first)
            test.advanceTimeBy(2)
            test.runCurrent()

            assertThat(puzzle()).isNotEqualTo(first)
            val frames = socket.received()
            assertThat(frames.map { it.type }).containsExactly("gameStarted", "raceState")
            assertThat(frames.countsDown()).isEqualTo(false)
        }

    @Test
    fun `a countdown stops when somebody plays again, and does not begin at an arrival`() =
        racing {
            val socket = connect(bob)
            connect(alice)
            giveUp(alice)
            giveUp(bob)
            val first = puzzle()
            val late = connect(carol)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            change { it.enter(carol.playerId)!! }
            rooms.changed(lobbyId)
            assertThat(socket.received().countsDown()).isEqualTo(false)

            test.advanceTimeBy(20_000)
            assertThat(puzzle()).isEqualTo(first)

            sessions.unregister(lobbyId, late)
            rooms.changed(lobbyId)
            assertThat(socket.received().countsDown()).isEqualTo(false)
        }

    @Test
    fun `a lost player still plays for the grace, then the countdown begins, unless they are back`() =
        racing {
            val bobs = connect(bob)
            val watching = connect(carol)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            val alices = connect(alice)
            giveUp(alice)

            fun lose() = rooms.lost(lobbyId, proved(bob))

            val first = lose()
            sessions.unregister(lobbyId, bobs)
            assertThat(rooms.racers(lobbyId)).isEqualTo(setOf(alice.playerId, bob.playerId, carol.playerId))
            val back = connect(bob)
            val second = lose()
            sessions.unregister(lobbyId, back)
            watching.received()

            rooms.absent(lobbyId, proved(bob), first)
            assertThat(watching.received()).isEmpty()
            rooms.absent(lobbyId, proved(bob), second)
            assertThat(watching.received().countsDown()).isEqualTo(true)
            assertThat(alices.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `whoever has not come over a minute after a restart is absent from the waiting room`() =
        waiting {
            val bobs = connect(bob)
            rooms.joined(lobbyId, bobs)
            assertThat(bobs.received().single().absent()).isEmpty()

            test.advanceTimeBy(61.seconds)
            assertThat(bobs.received().single().absent()).containsExactly("Alice")
        }

    @Test
    fun `a player is absent from the waiting room once their last connection is lost, and back with the first`() =
        waiting {
            val bobs = connect(bob)
            val (phone, computer) = connect(alice) to connect(alice, proved = false)
            rooms.snapshot(lobbyId)
            test.advanceTimeBy(61.seconds)
            bobs.received()

            endGrace(alice, lose(phone, alice))
            assertThat(bobs.received()).isEmpty()
            endGrace(alice, lose(computer, alice, proved = false), proved = false)
            assertThat(bobs.received().last().absent()).containsExactly("Alice")

            rooms.joined(lobbyId, connect(alice), backToWait = true)
            assertThat(bobs.received().single().absent()).isEmpty()
        }

    @Test
    fun `a player back within the grace was never absent from the waiting room`() =
        waiting {
            val bobs = connect(bob)
            val phone = connect(alice)
            rooms.snapshot(lobbyId)
            test.advanceTimeBy(61.seconds)
            bobs.received()

            val loss = lose(phone, alice)
            rooms.snapshot(lobbyId)
            rooms.joined(lobbyId, connect(alice), backToWait = true)
            endGrace(alice, loss)
            assertThat(bobs.received().map { it.absent() }).isEqualTo(listOf(emptyList(), emptyList()))
        }

    /** Bob signs in from another tab, a minute after the server opened; [block] gets the connections of Alice and of his first tab. */
    private fun signingInElsewhere(block: suspend Fixture.(RecordingSocket, RecordingSocket, Player) -> Unit) =
        waiting {
            val (alices, before) = connect(alice) to connect(bob)
            rooms.snapshot(lobbyId)
            test.advanceTimeBy(61.seconds)
            val signedIn = bob.copy(userId = UserId("11111111-1111-4111-8111-222222222222"))
            repo.mutate(lobbyId) { it.copy(players = listOf(alice, signedIn).associateBy(Player::playerId)) }
            listOf(alices, before).forEach { it.received() }
            rooms.snapshot(lobbyId)
            test.runCurrent()
            block(alices, before, signedIn)
        }

    @Test
    fun `a connection opened before its player signed in elsewhere is sent back, and they stay present meanwhile`() =
        signingInElsewhere { alices, before, signedIn ->
            assertThat(before.received().map { it.type }).containsExactly("seatGone", "error")
            assertThat(before.closed?.knownReason).isEqualTo(CloseReason.Codes.NORMAL)
            assertThat(rooms.racers(lobbyId)).isEqualTo(setOf(alice.playerId, signedIn.playerId))

            val back = connect(signedIn)
            rooms.joined(lobbyId, back, backToWait = true)
            test.advanceTimeBy(31.seconds)
            rooms.snapshot(lobbyId)
            assertThat(alices.received().filter { it.type == "lobbyState" }.flatMap { it.absent() }).isEmpty()
            assertThat(back.received().map { it.type }.toSet()).isEqualTo(setOf("lobbyState"))
        }

    @Test
    fun `whoever signed in elsewhere and does not come back is absent after the grace`() =
        signingInElsewhere { alices, _, _ ->
            test.advanceTimeBy(29.seconds)
            assertThat(alices.received().flatMap { it.absent() }).isEmpty()
            test.advanceTimeBy(2.seconds)
            assertThat(alices.received().last().absent()).containsExactly("Bob")
        }

    @Test
    fun `whoever has just taken a seat is not absent before the grace`() =
        waiting {
            rooms.absentees(repo.findById(lobbyId)!!)
            test.advanceTimeBy(61.seconds)
            repo.save(RaceSamples.waiting(alice, bob.copy(joinedAt = clock.now())))

            assertThat(rooms.absentees(repo.findById(lobbyId)!!)).isEqualTo(setOf(alice.playerId))
            test.advanceTimeBy(30.seconds)
            assertThat(rooms.absentees(repo.findById(lobbyId)!!)).isEqualTo(setOf(alice.playerId, bob.playerId))
        }

    @Test
    fun `an absence that cannot be told at once is told later`() =
        waiting {
            var failures = 0
            val races =
                object : RaceRepository by repo {
                    override suspend fun findRace(id: LobbyId): Race? = if (failures-- > 0) error("unreachable") else repo.findRace(id)
                }
            val rooms = LobbyRooms(repo, races, sessions, startRace, clock, test.backgroundScope)
            val bobs = connect(bob)
            val phone = connect(alice)
            rooms.snapshot(lobbyId)
            test.advanceTimeBy(61.seconds)
            bobs.received()

            val loss = rooms.lost(lobbyId, proved(alice))
            sessions.unregister(lobbyId, phone)
            failures = 2
            rooms.absent(lobbyId, proved(alice), loss)
            assertThat(bobs.received().last().absent()).containsExactly("Alice")
        }

    /** Bob watches while nobody plays any more and grid gives no puzzle; [tries] are the seconds since the start of the test. */
    private fun withoutGrid(
        retryAfter: Duration? = null,
        block: suspend Fixture.(RecordingSocket, MutableList<Long>) -> Unit,
    ) = racing {
        val socket = connect(bob)
        connect(alice)
        val tries = mutableListOf<Long>()
        fetch = {
            tries += test.testScheduler.currentTime / 1_000
            throw PuzzleFetchException("no puzzle", retryAfter = retryAfter)
        }
        giveUp(alice)
        giveUp(bob)
        assertThat(socket.received().countsDown()).isEqualTo(true)
        block(socket, tries)
    }

    @Test
    fun `a start that fails is tried again with no countdown shown, then left to the host`() =
        withoutGrid { socket, tries ->
            val first = puzzle()
            test.advanceTimeBy(10_001)
            assertThat(socket.received().map { it.nextStartAt() }).containsExactly(JsonNull)

            test.advanceTimeBy(60_000)
            assertThat(tries).containsExactly(10L, 15L, 20L, 25L)
            assertThat(socket.received().map { it.nextStartAt() }).containsExactly(JsonNull)

            fetch = { RaceSamples.puzzle(UUID.randomUUID()) }
            rooms.changed(lobbyId, RaceEvent.DEPARTURE)
            rooms.absent(lobbyId, proved(carol), rooms.lost(lobbyId, proved(carol)))
            test.advanceTimeBy(60_000)
            assertThat(puzzle()).isEqualTo(first)

            startRace.byHost(lobbyId, alice.sessionId, alice.userId, first, rooms.startTurn(lobbyId)) { rooms.racers(lobbyId) }
            socket.received()
            giveUp(alice)
            giveUp(bob)
            assertThat(socket.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `a late player who gives up after that does not start the next race either`() =
        withoutGrid { socket, _ ->
            test.advanceTimeBy(60_000)
            connect(carol)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            change { it.enter(carol.playerId)!! }
            rooms.changed(lobbyId)
            giveUp(carol)
            assertThat(socket.received().countsDown()).isEqualTo(false)
        }

    @Test
    fun `the next try waits as long as grid asks, and starts the race`() =
        withoutGrid(retryAfter = 20.seconds) { socket, tries ->
            val first = puzzle()
            test.advanceTimeBy(29_000)
            assertThat(tries).containsExactly(10L)
            socket.received()
            fetch = { RaceSamples.puzzle(UUID.randomUUID()) }
            test.advanceTimeBy(1_001)
            test.runCurrent()
            assertThat(puzzle()).isNotEqualTo(first)
            assertThat(socket.received().map { it.type }).containsExactly("gameStarted", "raceState")
        }

    @Test
    fun `the tries stop as soon as somebody plays again`() =
        withoutGrid { _, tries ->
            test.advanceTimeBy(10_001)
            connect(carol)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            change { it.enter(carol.playerId)!! }
            rooms.changed(lobbyId)
            giveUp(carol)
            test.advanceTimeBy(9_000)
            assertThat(tries).containsExactly(10L)
            test.advanceTimeBy(1_100)
            assertThat(tries).containsExactly(10L, 20L)
        }

    @Test
    fun `a departure begins the countdown only if it leaves nobody playing`() =
        racing {
            val socket = connect(bob)
            connect(alice)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            change { it.enter(carol.playerId)!! }
            val carols = connect(carol)
            rooms.changed(lobbyId)
            giveUp(alice)
            giveUp(bob)
            sessions.unregister(lobbyId, carols)
            // Somebody else's news may come between a departure and its own.
            rooms.changed(lobbyId)
            assertThat(socket.received().countsDown()).isEqualTo(false)
            rooms.changed(lobbyId, RaceEvent.DEPARTURE)
            assertThat(socket.received().countsDown()).isEqualTo(true)

            sessions.unregister(lobbyId, socket)
            rooms.changed(lobbyId)
            val back = connect(bob)
            rooms.changed(lobbyId)
            rooms.changed(lobbyId, RaceEvent.DEPARTURE)
            assertThat(back.received().countsDown()).isEqualTo(false)
        }

    /** The server starts again 5 seconds after both have given up; [socket] is the first connection to come back. */
    private suspend fun Fixture.restarted(socket: RecordingSocket): LobbyRooms {
        test.advanceTimeBy(5_000)
        return LobbyRooms(repo, repo, sessions, startRace, clock, test.backgroundScope).also {
            it.snapshotTo(lobbyId, socket)
            it.changed(lobbyId)
        }
    }

    @Test
    fun `after a restart there is no countdown, and the host starts`() =
        racing {
            connect(alice)
            val socket = connect(bob)
            for (player in listOf(alice, bob)) change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }

            val restarted = restarted(socket)
            test.advanceTimeBy(31_000)
            assertThat(socket.received().map { it.nextStartAt() }).containsExactly(JsonNull, JsonNull)

            startRace.byHost(lobbyId, alice.sessionId, alice.userId, puzzle(), restarted.startTurn(lobbyId)) { restarted.racers(lobbyId) }
            assertThat(socket.received().map { it.type }).containsExactly("gameStarted", "raceState")
        }

    @Test
    fun `after a restart a player who does not come back is absent, and the others go on`() =
        racing(alice, bob, carol) {
            for (player in listOf(alice, bob, carol)) change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            val socket = connect(bob)
            val restarted = restarted(socket)
            connect(carol)
            restarted.changed(lobbyId)
            test.advanceTimeBy(29_999)
            assertThat(socket.received().countsDown()).isEqualTo(false)
            test.advanceTimeBy(2)
            assertThat(socket.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `after a restart nobody starts alone before a second player is back`() =
        racing {
            for (player in listOf(alice, bob)) change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            val first = puzzle()
            val socket = connect(alice)
            val restarted = restarted(socket)

            suspend fun start() =
                startRace.byHost(lobbyId, alice.sessionId, alice.userId, first, restarted.startTurn(lobbyId)) { restarted.racers(lobbyId) }

            assertThat(start()).isInstanceOf(UseCaseOutcome.Failure::class)
            restarted.changed(lobbyId, RaceEvent.GIVE_UP)
            assertThat(socket.received().countsDown()).isEqualTo(false)

            connect(bob)
            assertThat(start()).isInstanceOf(UseCaseOutcome.Success::class)
        }

    @Test
    fun `a race played on the former server until the handover does not wait for whoever stays away`() =
        racing(alice, bob, carol) {
            test.advanceTimeBy(5_000)
            val next = LobbyRooms(repo, repo, sessions, startRace, clock, test.backgroundScope)
            test.advanceTimeBy(5_000)
            for (player in listOf(alice, bob, carol)) change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            val socket = connect(bob)
            next.snapshotTo(lobbyId, socket)
            next.changed(lobbyId)
            connect(carol)
            next.changed(lobbyId)
            test.advanceTimeBy(30_001)
            assertThat(socket.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `somebody still playing before a restart has the time to come back`() =
        racing(alice, bob, carol) {
            for (player in listOf(bob, carol)) change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            val socket = connect(bob)
            connect(carol)
            restarted(socket)
            test.advanceTimeBy(20_000)
            connect(alice)
            test.advanceTimeBy(60_000)
            assertThat(socket.received().countsDown()).isEqualTo(false)
        }

    @Test
    fun `without the host, the return of a second player begins the countdown`() =
        racing(alice, bob, carol) {
            for (player in listOf(alice, bob, carol)) change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            val socket = connect(bob)
            restarted(socket).run {
                test.advanceTimeBy(40_000)
                assertThat(socket.received().countsDown()).isEqualTo(false)

                connect(carol)
                changed(lobbyId)
                assertThat(
                    socket
                        .received()
                        .last()
                        .nextStartAt()
                        .jsonPrimitive.content,
                ).isEqualTo(clock.now().plusSeconds(10).toString())
            }
        }

    /** Bob and Carol watch while nobody plays any more, the host is away and grid gives no puzzle; [tries] as in [withoutGrid]. */
    private fun withoutGridNorHost(block: suspend Fixture.(RecordingSocket, RecordingSocket, MutableList<Long>) -> Unit) =
        racing(alice, bob, carol) {
            val (bobs, carols) = connect(bob) to connect(carol)
            val tries = mutableListOf<Long>()
            fetch = {
                tries += test.testScheduler.currentTime / 1_000
                throw PuzzleFetchException("no puzzle")
            }
            change { it.giveUp(alice.playerId, it.puzzleId(), clock.now())!! }
            giveUp(bob)
            giveUp(carol)
            assertThat(bobs.received().countsDown()).isEqualTo(true)
            block(bobs, carols, tries)
        }

    @Test
    fun `without the host the tries go on more slowly, with no countdown shown`() =
        withoutGridNorHost { bobs, _, tries ->
            test.advanceTimeBy(90_001)
            assertThat(tries).containsExactly(10L, 15L, 20L, 25L, 55L, 85L)
            rooms.changed(lobbyId)
            assertThat(bobs.received().map { it.nextStartAt() }.distinct()).containsExactly(JsonNull)

            fetch = { RaceSamples.puzzle(UUID.randomUUID()) }
            test.advanceTimeBy(30_000)
            assertThat(bobs.received().map { it.type }).containsExactly("gameStarted", "raceState")
        }

    @Test
    fun `the tries end when the host comes back, and only the host starts until they leave again`() =
        withoutGridNorHost { bobs, _, tries ->
            test.advanceTimeBy(30_000)
            val alices = connect(alice)
            rooms.changed(lobbyId)
            test.advanceTimeBy(300_000)
            assertThat(tries).containsExactly(10L, 15L, 20L, 25L)
            assertThat(bobs.received().countsDown()).isEqualTo(false)

            val loss = rooms.lost(lobbyId, proved(alice))
            sessions.unregister(lobbyId, alices)
            rooms.changed(lobbyId)
            assertThat(bobs.received().countsDown()).isEqualTo(false)
            rooms.absent(lobbyId, proved(alice), loss)
            assertThat(bobs.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `the tries end when a single player is left, and the countdown begins when another comes back`() =
        withoutGridNorHost { bobs, carols, tries ->
            test.advanceTimeBy(30_000)
            sessions.unregister(lobbyId, carols)
            test.advanceTimeBy(300_000)
            assertThat(tries).containsExactly(10L, 15L, 20L, 25L)
            bobs.received()

            connect(carol)
            rooms.changed(lobbyId)
            assertThat(bobs.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `a countdown that begins between two slow tries replaces them`() =
        withoutGridNorHost { _, _, tries ->
            test.advanceTimeBy(30_000)
            val dave = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000004"), carol.pseudonym, clock.now(), seat = 3)
            change { it.copy(lobby = it.lobby.copy(players = it.lobby.players + (dave.playerId to dave))).enter(dave.playerId)!! }
            connect(dave)
            rooms.changed(lobbyId)
            giveUp(dave)

            test.advanceTimeBy(60_000)
            assertThat(tries).containsExactly(10L, 15L, 20L, 25L, 40L, 45L, 50L, 55L, 85L)
        }

    /** The last try is still waiting for its puzzle when [leaving] go; gives whether the race of the others has started. */
    private suspend fun Fixture.startsAfterADeparture(vararg leaving: RecordingSocket): Boolean {
        val first = puzzle()
        test.advanceTimeBy(20_001)
        fetch = {
            delay(40.seconds)
            RaceSamples.puzzle(UUID.randomUUID())
        }
        test.advanceTimeBy(20_000)
        for (socket in leaving) {
            sessions.unregister(lobbyId, socket)
            rooms.changed(lobbyId, RaceEvent.DEPARTURE)
        }
        test.advanceTimeBy(10_000)
        assertThat(puzzle()).isEqualTo(first)
        test.advanceTimeBy(20_000)
        return puzzle() != first
    }

    @Test
    fun `a departure during a try changes nothing while two players are left, and stops it otherwise`() {
        withoutGridNorHost { bobs, carols, _ ->
            connect(alice)
            assertThat(startsAfterADeparture(carols)).isEqualTo(true)
            assertThat(repo.findRace(lobbyId)!!.grids.keys).isEqualTo(setOf(alice.playerId, bob.playerId))
            assertThat(bobs.received().map { it.type }.count { it == "gameStarted" }).isEqualTo(1)
        }
        withoutGridNorHost { bobs, carols, _ ->
            connect(alice)
            assertThat(startsAfterADeparture(carols, bobs)).isEqualTo(false)
        }
    }

    @Test
    fun `showing a shared lobby does not touch the races`() =
        runTest {
            val races =
                object : RaceRepository {
                    override suspend fun mutateRace(
                        id: LobbyId,
                        mutator: (Race) -> Race?,
                    ) = error("this takes the lobby's lock")
                }
            Fixture(this).run {
                val rooms = LobbyRooms(repo, races, sessions, startRace, clock, test.backgroundScope)
                assertThat(rooms.race(RaceSamples.waiting().copy(mode = LobbyMode.TOGETHER))).isNull()
            }
        }

    @Test
    fun `going back to the waiting room ends the countdown`() =
        racing {
            connect(alice)
            connect(bob)
            change { it.finishes(bob) }
            giveUp(alice)
            assertThat(rooms.race(repo.findById(lobbyId)!!)?.nextStartAt).isEqualTo(clock.now().plusSeconds(10).toString())

            assertThat(
                ReturnToSalonUseCase(repo, clock)(lobbyId, alice.sessionId, alice.userId, puzzle()),
            ).isInstanceOf<UseCaseOutcome.Success<*>>()
            rooms.changed(lobbyId)

            assertThat(rooms.race(repo.findById(lobbyId)!!)).isNull()
            test.advanceTimeBy(20_000)
            assertThat(repo.findById(lobbyId)!!.game).isNull()
        }

    @Test
    fun `a game that no longer reads does not keep the others from hearing of an account event`() =
        racing {
            val races =
                object : RaceRepository by repo {
                    override suspend fun findRace(id: LobbyId): Race? = error("unreadable")
                }
            val rooms = LobbyRooms(repo, races, sessions, startRace, clock, test.backgroundScope)

            WebSocketLobbyRosterBroadcaster(rooms).notifyRosterChanged(lobbyId)
        }
}
