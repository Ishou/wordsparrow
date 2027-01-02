package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.game.application.ports.IdleLobbies
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.Player
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import org.slf4j.Logger
import java.lang.reflect.Proxy
import java.time.Duration
import java.time.Instant

/**
 * Pure-domain tests for the lobby GC: time is fully under FakeClock control, no real
 * delay() loops here. The cancellation test below DOES exercise [LobbyGarbageCollector.run]
 * to prove the coroutine is cancelable on shutdown — required so app-shutdown tests
 * cannot leak threads.
 */
class LobbyGarbageCollectorTest {
    private val waitingTtl: Duration = Duration.ofHours(24)
    private val completedTtl: Duration = Duration.ofDays(7)
    private val ownerlessTtl: Duration = Duration.ofDays(7)
    private val inProgressTtl: Duration = Duration.ofDays(30)
    private val sweepInterval: Duration = Duration.ofMinutes(5)

    private fun harness(): GcHarness = GcHarness(waitingTtl, completedTtl, ownerlessTtl, inProgressTtl, sweepInterval)

    @Test
    fun `sweepOnce forgets the unseated session secrets older than 30 days`() =
        runTest {
            val h = harness()

            h.gc.sweepOnce()

            assertThat(h.secrets.cutoff).isEqualTo(h.clock.now().minus(Duration.ofDays(30)))
        }

    @Test
    fun `the groups of friends are swept too, and their failure stops nothing`() =
        runTest {
            val h = harness()
            var swept = 0
            val sweepGroups: suspend () -> Unit = { if (++swept == 1) error("no") }
            val gc = LobbyGarbageCollector(h.repo, h.secrets, h.clock, sweepGroups)

            repeat(2) { gc.sweepOnce() }

            assertThat(swept).isEqualTo(2)
        }

    @Test
    fun `sweepOnce evicts a WAITING lobby older than the waiting TTL`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value

            h.clock.advance(waitingTtl.plusMinutes(1))
            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(1)
            assertThat(h.repo.findById(lobby.id)).isNull()
        }

    @Test
    fun `sweepOnce keeps a WAITING lobby that is younger than the waiting TTL`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value

            h.clock.advance(waitingTtl.minusMinutes(1))
            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(0)
            assertThat(h.repo.findById(lobby.id)).isNotNull()
        }

    @Test
    fun `sweepOnce uses the 24h waiting TTL knob`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value

            // 23h59m: still within the 24h window, must NOT evict.
            h.clock.advance(Duration.ofHours(23).plusMinutes(59))
            assertThat(h.gc.sweepOnce()).isEqualTo(0)
            assertThat(h.repo.findById(lobby.id)).isNotNull()

            // Cross the 24h threshold: must evict.
            h.clock.advance(Duration.ofMinutes(2))
            assertThat(h.gc.sweepOnce()).isEqualTo(1)
            assertThat(h.repo.findById(lobby.id)).isNull()
        }

    @Test
    fun `sweepOnce evicts an owned IN_PROGRESS lobby idle beyond the in-progress TTL`() =
        runTest {
            val h = harness()
            val now = h.clock.now()
            val id = LobbyId.generate()
            val owned = inProgressLobby(id, ownerUserId = userA, lastActivityAt = now)
            h.repo.save(owned)

            // A disconnected owner leaves an immortal ghost under sticky ownership -- the 30d inactivity sweep reaps it.
            h.clock.advance(inProgressTtl.plusMinutes(1))
            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(1)
            assertThat(h.repo.findById(id)).isNull()
        }

    @Test
    fun `sweepOnce keeps an owned IN_PROGRESS lobby within the in-progress TTL`() =
        runTest {
            val h = harness()
            val now = h.clock.now()
            val id = LobbyId.generate()
            val owned = inProgressLobby(id, ownerUserId = userA, lastActivityAt = now)
            h.repo.save(owned)

            h.clock.advance(inProgressTtl.minusMinutes(1))
            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(0)
            assertThat(h.repo.findById(id)).isNotNull()
        }

    @Test
    fun `sweepOnce keeps an owned IN_PROGRESS lobby whose activity was touched recently`() =
        runTest {
            val h = harness()
            val id = LobbyId.generate()
            // Sit idle almost the whole window, then touch activity -- INACTIVITY resets, so a long-lived
            // but actively-played game is NOT evicted on age.
            h.clock.advance(inProgressTtl.plusDays(365))
            val touched = inProgressLobby(id, ownerUserId = userA, lastActivityAt = h.clock.now())
            h.repo.save(touched)

            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(0)
            assertThat(h.repo.findById(id)).isNotNull()
        }

    @Test
    fun `sweepOnce evicts an ownerless IN_PROGRESS lobby idle beyond the ownerless TTL`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            // An anonymous-created game has ownerUserId == null, so it is ownerless (ADR-0098 §4).
            h.clock.advance(ownerlessTtl.plusMinutes(1))
            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(1)
            assertThat(h.repo.findById(lobby.id)).isNull()
        }

    @Test
    fun `sweepOnce keeps a fresh ownerless IN_PROGRESS lobby within the ownerless TTL`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.clock.advance(ownerlessTtl.minusMinutes(1))
            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(0)
            assertThat(h.repo.findById(lobby.id)).isNotNull()
        }

    @Test
    fun `sweepOnce evicts a COMPLETED lobby older than the completed TTL`() =
        runTest {
            val h = harness()
            val now = h.clock.now()
            val id = LobbyId.generate()
            val completed =
                Lobby(
                    id = id,
                    code = LobbyCode.generate(),
                    ownerSessionId = sessionA,
                    state = LobbyLifecycleState.COMPLETED,
                    gridConfig = GridConfig(5, 5),
                    title = null,
                    players = linkedMapOf(Player(sessionA, alice, now).let { it.playerId to it }),
                    game =
                        GameSession(
                            puzzle = Samples.puzzle(),
                            entries = emptyMap(),
                            startedAt = now,
                            completedAt = now,
                        ),
                    // Set lastActivityAt comfortably past the 7d retention window so the next sweep evicts.
                    lastActivityAt = now.minus(completedTtl.plus(Duration.ofDays(1))),
                )
            h.repo.save(completed)

            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(1)
            assertThat(h.repo.findById(id)).isNull()
        }

    @Test
    fun `sweepOnce keeps an idle COMPLETED lobby whose seat carries a userId`() =
        runTest {
            val h = harness()
            val now = h.clock.now()
            val id = LobbyId.generate()
            val authedSeat = Player(sessionA, alice, now, userId = UserId("22222222-2222-2222-2222-222222222222"))
            val completed =
                Lobby(
                    id = id,
                    code = LobbyCode.generate(),
                    ownerSessionId = sessionA,
                    state = LobbyLifecycleState.COMPLETED,
                    gridConfig = GridConfig(5, 5),
                    title = null,
                    players = linkedMapOf(authedSeat.playerId to authedSeat),
                    game =
                        GameSession(
                            puzzle = Samples.puzzle(),
                            entries = emptyMap(),
                            startedAt = now,
                            completedAt = now,
                        ),
                    lastActivityAt = now.minus(completedTtl.plus(Duration.ofDays(365))),
                )
            h.repo.save(completed)

            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(0)
            assertThat(h.repo.findById(id)).isNotNull()
        }

    @Test
    fun `sweepOnce keeps a lobby that gained an authed seat between the scan and the eviction`() =
        runTest {
            val h = harness()
            val now = h.clock.now()
            val id = LobbyId.generate()

            fun withSeat(seat: Player): Lobby =
                Lobby(
                    id = id,
                    code = LobbyCode.generate(),
                    ownerSessionId = sessionA,
                    state = LobbyLifecycleState.COMPLETED,
                    gridConfig = GridConfig(5, 5),
                    title = null,
                    players = linkedMapOf(seat.playerId to seat),
                    game =
                        GameSession(
                            puzzle = Samples.puzzle(),
                            entries = emptyMap(),
                            startedAt = now,
                            completedAt = now,
                        ),
                    lastActivityAt = now.minus(completedTtl.plus(Duration.ofDays(1))),
                )
            h.repo.save(withSeat(Player(sessionA, alice, now, userId = UserId("22222222-2222-2222-2222-222222222222"))))
            // Stale scan result simulates rebindAnonSeats landing between findIdle and deleteIdle.
            val racingRepo =
                object : LobbyRepository by h.repo {
                    override suspend fun findIdle(
                        kind: IdleLobbies,
                        cutoff: Instant,
                    ): List<LobbyId> = listOf(id)
                }
            val gc =
                LobbyGarbageCollector(
                    repo = racingRepo,
                    secrets = h.secrets,
                    clock = h.clock,
                    sweepGroups = {},
                    waitingTtl = waitingTtl,
                    completedTtl = completedTtl,
                    sweepInterval = sweepInterval,
                )

            val evicted = gc.sweepOnce()

            assertThat(evicted).isEqualTo(0)
            assertThat(h.repo.findById(id)).isNotNull()
        }

    @Test
    fun `sweepOnce keeps a COMPLETED lobby younger than the completed TTL`() =
        runTest {
            val h = harness()
            val now = h.clock.now()
            val id = LobbyId.generate()
            val completed =
                Lobby(
                    id = id,
                    code = LobbyCode.generate(),
                    ownerSessionId = sessionA,
                    state = LobbyLifecycleState.COMPLETED,
                    gridConfig = GridConfig(5, 5),
                    title = null,
                    players = linkedMapOf(Player(sessionA, alice, now).let { it.playerId to it }),
                    game =
                        GameSession(
                            puzzle = Samples.puzzle(),
                            entries = emptyMap(),
                            startedAt = now,
                            completedAt = now,
                        ),
                    // 6 days old: under the 7-day retention floor.
                    lastActivityAt = now.minus(Duration.ofDays(6)),
                )
            h.repo.save(completed)

            assertThat(h.gc.sweepOnce()).isEqualTo(0)
            assertThat(h.repo.findById(id)).isNotNull()
        }

    @Test
    fun `state-changing use cases reset the activity clock and protect a lobby from sweep`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value

            // Just before the waiting TTL would expire, a player joins — should refresh lastActivityAt.
            h.clock.advance(waitingTtl.minusMinutes(1))
            h.join(lobby.id, sessionB, bob).requireSuccess()

            // Now advance another (waitingTtl - 1m). With the bump, total idle time since the join
            // is below the TTL, so the lobby must survive.
            h.clock.advance(waitingTtl.minusMinutes(1))
            assertThat(h.gc.sweepOnce()).isEqualTo(0)
            assertThat(h.repo.findById(lobby.id)).isNotNull()
        }

    @Test
    fun `sweepOnce evicts only the idle lobbies, leaving fresh ones in place`() =
        runTest {
            val h = harness()
            val stale = h.create(sessionA, alice).value

            // Advance past the waiting TTL so 'stale' is evictable.
            h.clock.advance(waitingTtl.plusMinutes(1))

            // Then create a fresh lobby just before the sweep runs.
            val fresh = h.create(sessionB, bob).value
            // sessionC creates yet another which has just been created — also fresh.
            val brandNew = h.create(sessionC, Pseudonym("Carol")).value

            val evicted = h.gc.sweepOnce()

            assertThat(evicted).isEqualTo(1)
            val remainingIds =
                listOfNotNull(h.repo.findById(stale.id), h.repo.findById(fresh.id), h.repo.findById(brandNew.id))
                    .map { it.id }
            assertThat(remainingIds).doesNotContain(stale.id)
            assertThat(remainingIds).contains(fresh.id)
            assertThat(remainingIds).contains(brandNew.id)
        }

    // The repo can return a snapshot but the lobby may have been touched between the scan
    // and the eviction. deleteIdle re-validates and refuses to delete a now-fresh
    // lobby. We simulate this by mutating the lobby between findIdle and the next sweep
    // — easier: stamp the lobby fresh and verify a second sweep is a no-op.
    @Test
    fun `sweepOnce is safe to call repeatedly with no candidates`() =
        runTest {
            val h = harness()
            h.create(sessionA, alice)
            assertThat(h.gc.sweepOnce()).isEqualTo(0)
            assertThat(h.gc.sweepOnce()).isEqualTo(0)
        }

    @Test
    fun `a step or a lobby that fails stops no other`() =
        runTest {
            val h = harness()
            val lobbies = List(3) { inProgressLobby(LobbyId.generate(), userA, h.clock.now()) }
            lobbies.forEach { h.repo.save(it) }
            val failing =
                object : LobbyRepository by h.repo {
                    override suspend fun findIdle(
                        kind: IdleLobbies,
                        cutoff: Instant,
                    ): List<LobbyId> = if (kind == IdleLobbies.COMPLETED) error("no") else h.repo.findIdle(kind, cutoff)

                    override suspend fun deleteIdle(
                        id: LobbyId,
                        kind: IdleLobbies,
                        cutoff: Instant,
                    ): Boolean = if (id == lobbies[1].id) error("no") else h.repo.deleteIdle(id, kind, cutoff)
                }
            h.clock.advance(inProgressTtl)

            val warnings = mutableListOf<List<Any?>>()
            val log =
                Proxy.newProxyInstance(javaClass.classLoader, arrayOf(Logger::class.java)) { _, method, args ->
                    if (method.name == "warn") warnings += args.drop(1).flatMap { (it as? Array<*>)?.toList() ?: listOf(it) }
                    null
                } as Logger

            assertThat(LobbyGarbageCollector(failing, h.secrets, h.clock, {}, log = log).sweepOnce()).isEqualTo(2)

            val error = "IllegalStateException"
            assertThat(warnings).isEqualTo(listOf(listOf("COMPLETED", null, error), listOf("IN_PROGRESS", lobbies[1].id.value, error)))

            assertThat(lobbies.map { h.repo.findById(it.id) != null }).isEqualTo(listOf(false, true, false))
            assertThat(h.secrets.cutoff).isNotNull()
        }

    @Test
    fun `a deleted account is refused for an hour, then forgotten`() =
        runTest {
            val h = harness()
            h.repo.refuseAccount(userA, h.clock.now())

            h.clock.advance(Duration.ofHours(1))
            h.gc.sweepOnce()
            assertThat(h.repo.refused.keys).isEqualTo(setOf(userA))

            h.clock.advance(Duration.ofSeconds(1))
            h.gc.sweepOnce()
            assertThat(h.repo.refused.keys).isEqualTo(emptySet<UserId>())
        }

    @Test
    fun `run launches a coroutine that is cancelable cleanly`() =
        runBlocking {
            val h = harness()
            val supervisor = SupervisorJob()
            val scope = CoroutineScope(Dispatchers.Default + supervisor)

            val job: Job = h.gc.run(scope)
            // Give the GC one tick to start (it will hit `delay(sweepInterval)` immediately).
            // Then cancel and confirm it returns promptly without leaking.
            job.cancelAndJoin()

            assertThat(job.isCancelled).isEqualTo(true)
            assertThat(job.isCompleted).isEqualTo(true)
            supervisor.cancel()
        }

    private fun inProgressLobby(
        id: LobbyId,
        ownerUserId: UserId?,
        lastActivityAt: Instant,
    ): Lobby =
        Lobby(
            id = id,
            code = LobbyCode.generate(),
            ownerSessionId = sessionA,
            ownerUserId = ownerUserId,
            state = LobbyLifecycleState.IN_PROGRESS,
            gridConfig = GridConfig(5, 5),
            title = null,
            players = linkedMapOf(Player(sessionA, alice, lastActivityAt, userId = ownerUserId).let { it.playerId to it }),
            game =
                GameSession(
                    puzzle = Samples.puzzle(),
                    entries = emptyMap(),
                    startedAt = lastActivityAt,
                    completedAt = null,
                ),
            lastActivityAt = lastActivityAt,
        )
}

internal class GcHarness(
    waitingTtl: Duration,
    completedTtl: Duration,
    ownerlessTtl: Duration,
    inProgressTtl: Duration,
    sweepInterval: Duration,
) {
    val clock = FakeClock()
    val repo = InMemoryLobbyRepository()
    val secrets = PurgeRecorder()
    val provider = FakePuzzleProvider(Samples.puzzle())
    val create = CreateLobbyUseCase(repo, clock)
    val join = JoinLobbyUseCase(repo, clock)
    val start = StartGameUseCase(repo, provider, clock)
    val gc =
        LobbyGarbageCollector(
            repo = repo,
            secrets = secrets,
            clock = clock,
            sweepGroups = {},
            waitingTtl = waitingTtl,
            completedTtl = completedTtl,
            ownerlessTtl = ownerlessTtl,
            inProgressTtl = inProgressTtl,
            sweepInterval = sweepInterval,
        )

    suspend fun create(
        s: SessionId,
        p: Pseudonym,
    ) = create.invoke(s, p)

    suspend fun join(
        l: LobbyId,
        s: SessionId,
        p: Pseudonym,
    ) = join.invoke(l, s, p, code = repo.findById(l)?.code?.value)

    suspend fun start(
        l: LobbyId,
        s: SessionId,
    ) = start.invoke(l, s)
}

/** Remembers nothing but the cutoff of the last purge. */
internal class PurgeRecorder : SessionSecretRepository {
    var cutoff: Instant? = null

    override suspend fun find(sessionId: SessionId): String? = null

    override suspend fun remember(
        sessionId: SessionId,
        hash: String,
    ): String = hash

    override suspend fun forget(sessionId: SessionId) = Unit

    override suspend fun forgetUnseated(cutoff: Instant): Int {
        this.cutoff = cutoff
        return 0
    }
}
