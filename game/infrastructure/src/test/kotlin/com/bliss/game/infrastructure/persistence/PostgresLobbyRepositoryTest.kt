package com.bliss.game.infrastructure.persistence

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.containsAtLeast
import assertk.assertions.containsExactly
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.containsOnly
import assertk.assertions.doesNotContain
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.ClaimOutcome
import com.bliss.game.application.ports.EraseSessionResult
import com.bliss.game.application.ports.IdleLobbies
import com.bliss.game.application.ports.RelinquishOutcome
import com.bliss.game.domain.BlockCell
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.DefinitionCell
import com.bliss.game.domain.GameArrow
import com.bliss.game.domain.GameClue
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GameDefinitionClue
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.LobbyTitle
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.domain.signedIn
import com.bliss.game.infrastructure.RaceRepositoryContract
import com.bliss.game.infrastructure.SeatMovesContract
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Nested
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.sql.Connection
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

/**
 * Contract test for [PostgresLobbyRepository] against the real V1 schema
 * applied by Flyway inside a Testcontainers Postgres. Mirrors the boot
 * pattern in [com.bliss.grid.infrastructure.persistence.PostgresPuzzleRepositoryTest]
 * (grid context) and [MigrationTest] (this module).
 *
 * Covers every method on the LobbyRepository port plus the FOR-UPDATE
 * concurrency contract that the in-memory adapter promises via
 * ReentrantLock.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresLobbyRepositoryTest : SeatMovesContract() {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    override lateinit var repo: PostgresLobbyRepository

    private val baseInstant: Instant = Instant.parse("2026-05-11T10:00:00Z")
    private val sessionA = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b")
    private val sessionB = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c")
    private val sessionC = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6d")

    @Nested
    inner class Races : RaceRepositoryContract<PostgresLobbyRepository>({ repo }, { PostgresSessionSecretRepository(dataSource) }) {
        override suspend fun <R> withConn(block: suspend (Connection) -> R): R = this@PostgresLobbyRepositoryTest.withConn(block)

        @Test
        fun `the rows of the race before are gone from the table once the next one starts`() =
            runTest {
                assertThat(countChildRows("race_grids", twoRaces().lobby.id)).isEqualTo(2)
            }
    }

    @BeforeAll
    fun startPostgres() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        pg = PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine")).apply { start() }
        dataSource =
            HikariDataSource(
                HikariConfig().apply {
                    jdbcUrl = pg.jdbcUrl
                    username = pg.username
                    password = pg.password
                    maximumPoolSize = 4
                },
            )
        Flyway
            .configure()
            .dataSource(dataSource)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        repo = PostgresLobbyRepository(dataSource)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTables() {
        if (!::repo.isInitialized) return
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.executeUpdate("TRUNCATE lobbies, refused_accounts CASCADE") }
        }
    }

    @Test
    fun `save then findById round-trips a WAITING lobby`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate())

            repo.save(lobby)
            val loaded = repo.findById(lobby.id)

            assertThat(loaded).isEqualTo(lobby)
        }

    @Test
    fun `seats survive a round-trip, and a row written without one gets the lowest free seat`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate())
            val bob = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(1), seat = 1)
            val carol = Player(sessionC, Pseudonym("Carol"), baseInstant.plusSeconds(2), seat = 2)
            repo.save(lobby.copy(players = lobby.players + (bob.playerId to bob) + (carol.playerId to carol)))
            dataSource.connection.use { conn ->
                conn.prepareStatement("UPDATE lobby_players SET seat = NULL WHERE session_id = ?").use { ps ->
                    ps.setObject(1, UUID.fromString(sessionB.value))
                    ps.executeUpdate()
                }
            }

            val seats = repo.findById(lobby.id)!!.players.mapValues { it.value.seat }

            assertThat(seats[bob.playerId]).isEqualTo(1)
            assertThat(seats[carol.playerId]).isEqualTo(2)
        }

    @Test
    fun `save then findById round-trips an IN_PROGRESS lobby including game and entries`() =
        runTest {
            val lobby = inProgressLobby(id = LobbyId.generate())

            repo.save(lobby)
            val loaded = repo.findById(lobby.id)

            assertThat(loaded).isNotNull()
            assertThat(loaded!!).isEqualTo(lobby)
            val loadedGame = loaded.game
            val originalGame = lobby.game
            assertThat(loadedGame).isNotNull()
            assertThat(loadedGame!!.entries).isEqualTo(originalGame!!.entries)
            assertThat(loadedGame.lockedPositions).isEqualTo(originalGame.lockedPositions)
        }

    // ADR-0066 (e): an authed seat persists via lobby_players.user_id and reconstructs keyed on the account playerId; the account-scoped lockedBy round-trips through game_payload JSONB.
    @Test
    fun `authed player and account-scoped lock survive a round-trip`() =
        runTest {
            val ownerUserId = UserId("33333333-3333-4333-8333-333333333333")
            val lobby = inProgressLobby(id = LobbyId.generate(), ownerUserId = ownerUserId)

            repo.save(lobby)
            val loaded = repo.findById(lobby.id)

            assertThat(loaded).isNotNull()
            val accountPlayerId = PlayerId(ownerUserId.value)
            assertThat(loaded!!.players.keys).isEqualTo(setOf(accountPlayerId))
            assertThat(
                loaded.players.values
                    .single()
                    .userId,
            ).isEqualTo(ownerUserId)
            assertThat(loaded.hasJoined(accountPlayerId)).isTrue()
            assertThat(loaded.game!!.lockedPositions[Position(0, 0)]).isEqualTo(accountPlayerId)
        }

    // ADR-0086 back-compat: legacy game_payload has lockedPositions entries with no `lockedBy`; the reader must hydrate them (absent -> SessionId.ANON) instead of 400ing the my-lobbies read.
    @Test
    fun `findById tolerates a legacy game_payload whose lockedPositions omit lockedBy`() =
        runTest {
            val id = LobbyId.generate()
            val ownerUserId = UserId("99999999-9999-4999-8999-999999999999")
            insertLegacyLobbyRow(id, ownerUserId, legacyPayloadWithoutLockedBy())

            val loaded = repo.findById(id)

            assertThat(loaded).isNotNull()
            val game = loaded!!.game
            assertThat(game).isNotNull()
            assertThat(game!!.lockedPositions).isEqualTo(mapOf(Position(0, 0) to PlayerId(SessionId.ANON.value)))
        }

    @Test
    fun `findByUserId tolerates a legacy game_payload whose lockedPositions omit lockedBy`() =
        runTest {
            val id = LobbyId.generate()
            val ownerUserId = UserId("99999999-9999-4999-8999-999999999999")
            insertLegacyLobbyRow(id, ownerUserId, legacyPayloadWithoutLockedBy())

            val result = repo.findByUserId(ownerUserId)

            assertThat(result.map { it.id }).containsExactly(id)
            assertThat(result[0].game!!.lockedPositions).isEqualTo(mapOf(Position(0, 0) to PlayerId(SessionId.ANON.value)))
        }

    @Test
    fun `save is idempotent - saving the same lobby twice yields the same state`() =
        runTest {
            val lobby = inProgressLobby(id = LobbyId.generate())

            repo.save(lobby)
            repo.save(lobby)

            assertThat(repo.findById(lobby.id)).isEqualTo(lobby)
        }

    @Test
    fun `save replaces children on update - removed players and entries disappear`() =
        runTest {
            val original =
                inProgressLobby(id = LobbyId.generate()).let { l ->
                    val secondPlayer = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10))
                    l.copy(players = l.players + (secondPlayer.playerId to secondPlayer))
                }
            repo.save(original)

            // Remove Bob and one of the entries on update.
            val originalGame = original.game!!
            val firstEntry = originalGame.entries.entries.first()
            val trimmed =
                original.copy(
                    players = original.players - (original.seatBySession(sessionB)?.playerId ?: PlayerId(sessionB.value)),
                    game = originalGame.copy(entries = mapOf(firstEntry.key to firstEntry.value)),
                )
            repo.save(trimmed)

            val loaded = repo.findById(original.id)
            assertThat(loaded).isNotNull()
            assertThat(loaded!!.players).hasSize(1)
            assertThat(loaded.game!!.entries).hasSize(1)
        }

    @Test
    fun `findByCode returns null when code is unknown`() =
        runTest {
            assertThat(repo.findByCode(LobbyCode.generate())).isNull()
        }

    @Test
    fun `findByCode returns the saved lobby`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate())
            repo.save(lobby)

            val loaded = repo.findByCode(lobby.code)

            assertThat(loaded).isEqualTo(lobby)
        }

    @Test
    fun `findWaitingByOwnerSession returns null when no waiting lobby exists`() =
        runTest {
            assertThat(repo.findWaitingByOwnerSession(sessionA)).isNull()
        }

    @Test
    fun `findWaitingByOwnerSession returns the waiting lobby owned by the session`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)

            val loaded = repo.findWaitingByOwnerSession(sessionA)

            assertThat(loaded).isEqualTo(lobby)
        }

    @Test
    fun `findWaitingByOwnerSession does not return IN_PROGRESS lobbies for the same owner`() =
        runTest {
            val lobby = inProgressLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)

            assertThat(repo.findWaitingByOwnerSession(sessionA)).isNull()
        }

    @Test
    fun `findWaitingByOwnerUser returns the WAITING lobby whose owner seat holds the userId`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
            repo.save(lobby)

            val loaded = repo.findWaitingByOwnerUser(userId)

            assertThat(loaded).isEqualTo(lobby)
        }

    @Test
    fun `findWaitingByOwnerUser returns null when no waiting lobby carries the userId`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            repo.save(waitingLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = null))

            assertThat(repo.findWaitingByOwnerUser(userId)).isNull()
        }

    @Test
    fun `findWaitingByOwnerUser does not return IN_PROGRESS lobbies for the same user`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            repo.save(inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId))

            assertThat(repo.findWaitingByOwnerUser(userId)).isNull()
        }

    // ADR-0098 §1: the active-game quota counts WAITING and IN_PROGRESS owned lobbies (invert the
    // findWaitingByOwnerUser IN_PROGRESS exclusion above), keyed on owner_user_id.
    @Test
    fun `findActiveByOwnerUser returns a WAITING owned lobby`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
            repo.save(lobby)

            assertThat(repo.findActiveByOwnerUser(userId)).isEqualTo(lobby)
        }

    @Test
    fun `findActiveByOwnerUser returns an IN_PROGRESS owned lobby`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val lobby = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
            repo.save(lobby)

            assertThat(repo.findActiveByOwnerUser(userId)!!.id).isEqualTo(lobby.id)
        }

    @Test
    fun `findActiveByOwnerUser ignores a COMPLETED owned lobby`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val completed =
                inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
                    .let {
                        it.copy(
                            state = LobbyLifecycleState.COMPLETED,
                            game = it.game!!.copy(completedAt = baseInstant.plusSeconds(120)),
                        )
                    }
            repo.save(completed)

            assertThat(repo.findActiveByOwnerUser(userId)).isNull()
        }

    @Test
    fun `findActiveByOwnerUser returns null for a relinquished (ownerless) lobby`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            repo.save(inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = null))

            assertThat(repo.findActiveByOwnerUser(userId)).isNull()
        }

    // ADR-0098 §4: ownerless (owner_user_id IS NULL) non-terminal lobbies idle past the cutoff.
    @Test
    fun `findIdle OWNERLESS returns ownerless non-terminal lobbies at or before the cutoff`() =
        runTest {
            val idleWaiting =
                waitingLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = null)
                    .copy(lastActivityAt = baseInstant.minusSeconds(3600))
            val idleInProgress =
                inProgressLobby(id = LobbyId.generate(), owner = sessionB, ownerUserId = null)
                    .copy(lastActivityAt = baseInstant.minusSeconds(3600))
            val ownedInProgress =
                inProgressLobby(
                    id = LobbyId.generate(),
                    owner = sessionC,
                    ownerUserId = UserId("11111111-1111-1111-1111-111111111111"),
                ).copy(lastActivityAt = baseInstant.minusSeconds(3600))
            val freshOwnerless =
                waitingLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = null)
                    .copy(lastActivityAt = baseInstant.plusSeconds(3600))
            repo.save(idleWaiting)
            repo.save(idleInProgress)
            repo.save(ownedInProgress)
            repo.save(freshOwnerless)

            val result = repo.findIdle(IdleLobbies.OWNERLESS, baseInstant)

            assertThat(result).containsExactlyInAnyOrder(idleWaiting.id, idleInProgress.id)
        }

    @Test
    fun `findIdle OWNERLESS excludes COMPLETED ownerless lobbies`() =
        runTest {
            // completedLobby defaults ownerUserId to null (inProgressLobby default), so it is ownerless.
            val completedOwnerless =
                completedLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.minusSeconds(3600))
            repo.save(completedOwnerless)

            assertThat(repo.findIdle(IdleLobbies.OWNERLESS, baseInstant)).isEmpty()
        }

    @Test
    fun `findIdle WAITING returns waiting lobbies at or before the cutoff and excludes IN_PROGRESS`() =
        runTest {
            val idleWaiting =
                waitingLobby(
                    id = LobbyId.generate(),
                    lastActivityAt = baseInstant.minusSeconds(3600),
                )
            val freshWaiting =
                waitingLobby(
                    id = LobbyId.generate(),
                    owner = sessionB,
                    lastActivityAt = baseInstant.plusSeconds(3600),
                )
            val idleInProgress =
                inProgressLobby(
                    id = LobbyId.generate(),
                    owner = sessionC,
                ).let { it.copy(lastActivityAt = baseInstant.minusSeconds(3600)) }
            repo.save(idleWaiting)
            repo.save(freshWaiting)
            repo.save(idleInProgress)

            val result = repo.findIdle(IdleLobbies.WAITING, baseInstant)

            assertThat(result).containsExactly(idleWaiting.id)
        }

    @Test
    fun `findIdle IN_PROGRESS returns in-progress lobbies at or before the cutoff and excludes WAITING and COMPLETED`() =
        runTest {
            val idleInProgress =
                inProgressLobby(
                    id = LobbyId.generate(),
                    owner = sessionA,
                    ownerUserId = UserId("11111111-1111-1111-1111-111111111111"),
                ).copy(lastActivityAt = baseInstant.minusSeconds(3600))
            val freshInProgress =
                inProgressLobby(
                    id = LobbyId.generate(),
                    owner = sessionB,
                    ownerUserId = UserId("22222222-2222-2222-2222-222222222222"),
                ).copy(lastActivityAt = baseInstant.plusSeconds(3600))
            val idleWaiting =
                waitingLobby(id = LobbyId.generate(), owner = sessionC, lastActivityAt = baseInstant.minusSeconds(3600))
            val idleCompleted =
                completedLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.minusSeconds(3600))
            repo.save(idleInProgress)
            repo.save(freshInProgress)
            repo.save(idleWaiting)
            repo.save(idleCompleted)

            val result = repo.findIdle(IdleLobbies.IN_PROGRESS, baseInstant)

            assertThat(result).containsExactly(idleInProgress.id)
        }

    @Test
    fun `findIdle COMPLETED returns completed lobbies at or before the cutoff and excludes WAITING and IN_PROGRESS`() =
        runTest {
            val idleCompleted =
                completedLobby(
                    id = LobbyId.generate(),
                    owner = sessionA,
                ).let { it.copy(lastActivityAt = baseInstant.minusSeconds(3600)) }
            val freshCompleted =
                completedLobby(
                    id = LobbyId.generate(),
                    owner = sessionB,
                ).let { it.copy(lastActivityAt = baseInstant.plusSeconds(3600)) }
            val idleWaiting =
                waitingLobby(
                    id = LobbyId.generate(),
                    owner = sessionC,
                    lastActivityAt = baseInstant.minusSeconds(3600),
                )
            repo.save(idleCompleted)
            repo.save(freshCompleted)
            repo.save(idleWaiting)

            val result = repo.findIdle(IdleLobbies.COMPLETED, baseInstant)

            assertThat(result).containsExactly(idleCompleted.id)
        }

    @Test
    fun `a game that no longer reads is cleaned up like the others`() =
        runTest {
            val ids =
                listOf(LobbyLifecycleState.IN_PROGRESS, LobbyLifecycleState.COMPLETED).map { state ->
                    val game = inProgressLobby(id = LobbyId.generate())
                    val finished = game.game!!.copy(completedAt = baseInstant)
                    repo.save(if (state == LobbyLifecycleState.COMPLETED) game.copy(state = state, game = finished) else game)
                    makeUnreadable(game.id)
                    game.id
                }
            val cutoff = baseInstant.plusSeconds(60)

            for ((id, kind) in ids.zip(listOf(IdleLobbies.OWNERLESS, IdleLobbies.COMPLETED))) {
                assertThat(repo.findIdle(kind, cutoff)).containsExactly(id)
                assertThat(repo.deleteIdle(id, kind, cutoff.minusSeconds(1))).isEqualTo(false)
                assertThat(repo.deleteIdle(id, kind, cutoff)).isEqualTo(true)
                assertThat(repo.findById(id)).isNull()
            }
        }

    @Test
    fun `a finished game whose player signs in while the cleanup waits for it stays`() =
        runBlocking {
            val lobby = completedLobby(LobbyId.generate())
            repo.save(lobby)
            val cutoff = baseInstant.plusSeconds(3600)
            val signedIn = Player(sessionA, Pseudonym("Isho"), baseInstant, userId = UserId("44444444-4444-4444-4444-444444444444"))
            lateinit var deleted: Deferred<Boolean>

            repo.mutate(lobby.id) { current ->
                deleted = async(Dispatchers.IO) { repo.deleteIdle(lobby.id, IdleLobbies.COMPLETED, cutoff) }
                awaitBlockedTransaction()
                current.copy(players = mapOf(signedIn.playerId to signedIn))
            }

            assertThat(deleted.await()).isEqualTo(false)
            assertThat(repo.findById(lobby.id)!!.players.keys).isEqualTo(setOf(signedIn.playerId))
        }

    // ADR-0039 amendment 2026-05-12: WAITING lobbies are excluded from the
    // "Mes parties" listing; only IN_PROGRESS and COMPLETED are returned,
    // ordered by lastActivityAt descending.
    @Test
    fun `findBySessionId returns only IN_PROGRESS and COMPLETED ordered by lastActivityAt desc`() =
        runTest {
            val waiting =
                waitingLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.minusSeconds(60))
            val inProgress =
                inProgressLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.plusSeconds(60))
            val completed =
                completedLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant)
            val otherSession =
                inProgressLobby(id = LobbyId.generate(), owner = sessionB)
                    .copy(lastActivityAt = baseInstant.plusSeconds(120))
            repo.save(waiting)
            repo.save(inProgress)
            repo.save(completed)
            repo.save(otherSession)

            val result = repo.findBySessionId(sessionA)

            assertThat(result.map { it.id }).containsExactly(inProgress.id, completed.id)
        }

    @Test
    fun `findBySessionId excludes a WAITING lobby and returns the IN_PROGRESS one`() =
        runTest {
            val waiting =
                waitingLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.plusSeconds(10))
            val inProgress =
                inProgressLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.plusSeconds(20))
            repo.save(waiting)
            repo.save(inProgress)

            val result = repo.findBySessionId(sessionA)

            assertThat(result.map { it.id }).containsExactly(inProgress.id)
        }

    @Test
    fun `findBySessionId still returns COMPLETED lobbies`() =
        runTest {
            val completed =
                completedLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(lastActivityAt = baseInstant.plusSeconds(5))
            repo.save(completed)

            val result = repo.findBySessionId(sessionA)

            assertThat(result.map { it.id }).containsExactly(completed.id)
        }

    // ADR-0055 amendment 2026-07-03: an authed seat exempts a COMPLETED lobby from GC.
    @Test
    fun `findIdle COMPLETED excludes an idle COMPLETED lobby whose seat carries a userId`() =
        runTest {
            val authed =
                completedLobby(id = LobbyId.generate(), owner = sessionA)
                    .let {
                        it.copy(
                            players =
                                it.players.mapValues { (_, p) ->
                                    p.copy(userId = UserId("44444444-4444-4444-4444-444444444444"))
                                },
                            lastActivityAt = baseInstant.minusSeconds(3600),
                        )
                    }
            val anonIdle =
                completedLobby(id = LobbyId.generate(), owner = sessionB)
                    .copy(lastActivityAt = baseInstant.minusSeconds(3600))
            repo.save(authed)
            repo.save(anonIdle)

            val result = repo.findIdle(IdleLobbies.COMPLETED, baseInstant)

            assertThat(result).containsExactly(anonIdle.id)
        }

    // ADR-0055/0066 regression: after the leave-grace drops the owner seat, only owner_user_id marks the lobby as authed — the GC must not delete it despite there being no authed seat.
    @Test
    fun `findIdle COMPLETED excludes an owner-owned lobby after the owner seat is gone`() =
        runTest {
            val ownerUserId = UserId("66666666-6666-6666-6666-666666666666")
            val ownerOwned =
                completedLobby(id = LobbyId.generate(), owner = sessionA)
                    .copy(ownerUserId = ownerUserId, lastActivityAt = baseInstant.minusSeconds(3600))
            repo.save(ownerOwned)
            // Leave-grace equivalent: the owner's seat is dropped, keeping the row and owner_user_id.
            repo.mutate(
                ownerOwned.id,
            ) { it.copy(players = it.players - (it.seatBySession(sessionA)?.playerId ?: PlayerId(sessionA.value))) }
            val anonIdle =
                completedLobby(id = LobbyId.generate(), owner = sessionB)
                    .copy(lastActivityAt = baseInstant.minusSeconds(3600))
            repo.save(anonIdle)

            val result = repo.findIdle(IdleLobbies.COMPLETED, baseInstant)

            assertThat(result).containsExactly(anonIdle.id)
        }

    // ADR-0066: cross-device union keyed by the seat userId stamped at rebind.
    @Test
    fun `findByUserId unions seats across sessions and keeps the state filter and ordering`() =
        runTest {
            val userId = UserId("22222222-2222-2222-2222-222222222222")
            val phone =
                inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
                    .copy(lastActivityAt = baseInstant.plusSeconds(60))
            val laptop =
                completedLobby(id = LobbyId.generate(), owner = sessionB)
                    .let { it.copy(players = it.players.mapValues { (_, p) -> p.copy(userId = userId) }, lastActivityAt = baseInstant) }
            val waiting =
                waitingLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
                    .copy(lastActivityAt = baseInstant.plusSeconds(120))
            val stranger = inProgressLobby(id = LobbyId.generate(), owner = sessionB)
            repo.save(phone)
            repo.save(laptop)
            repo.save(waiting)
            repo.save(stranger)

            val result = repo.findByUserId(userId)

            assertThat(result.map { it.id }).containsExactly(phone.id, laptop.id)
        }

    @Test
    fun `findByUserId returns empty when no seat carries the userId`() =
        runTest {
            repo.save(inProgressLobby(id = LobbyId.generate(), owner = sessionA))

            val result = repo.findByUserId(UserId("33333333-3333-3333-3333-333333333333"))

            assertThat(result).isEmpty()
        }

    // ADR-0066 amendment 2026-07-05 regression: after the leave-grace drops the owner's lobby_players seat, the owner arm keeps the started lobby visible on the user tab.
    @Test
    fun `findByUserId still returns an owner-owned lobby after the owner leaves lobby_players`() =
        runTest {
            val userId = UserId("55555555-5555-5555-5555-555555555555")
            val lobby = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userId)
            repo.save(lobby)

            // Leave-grace equivalent: LeaveLobbyUseCase drops the owner's seat, keeping the row.
            val afterLeave =
                repo.mutate(lobby.id) {
                    it.copy(
                        players =
                            it.players - (it.seatBySession(sessionA)?.playerId ?: PlayerId(sessionA.value)),
                    )
                }

            assertThat(afterLeave).isNotNull()
            assertThat(afterLeave!!.players).isEmpty()
            assertThat(afterLeave.ownerUserId).isEqualTo(userId)
            assertThat(repo.findByUserId(userId).map { it.id }).containsExactly(lobby.id)
        }

    @Test
    fun `findBySessionId returns empty when the session is not in any lobby`() =
        runTest {
            repo.save(inProgressLobby(id = LobbyId.generate(), owner = sessionA))

            assertThat(repo.findBySessionId(sessionB)).isEmpty()
        }

    @Test
    fun `findBySessionId returns lobbies the session owns even after they left lobby_players`() =
        runTest {
            val ownedButLeft =
                Lobby(
                    id = LobbyId.generate(),
                    ownerSessionId = sessionA,
                    players = mapOf(Player(sessionB, Pseudonym("Bob"), baseInstant).let { it.playerId to it }),
                    state = LobbyLifecycleState.IN_PROGRESS,
                    gridConfig = GridConfig(samplePuzzle().width, samplePuzzle().height),
                    game =
                        GameSession(
                            puzzle = samplePuzzle(),
                            entries = emptyMap(),
                            startedAt = baseInstant,
                            completedAt = null,
                            lockedPositions = emptyMap(),
                        ),
                    lastActivityAt = baseInstant.plusSeconds(30),
                    code = LobbyCode.generate(),
                )
            repo.save(ownedButLeft)

            val result = repo.findBySessionId(sessionA)

            assertThat(result.map { it.id }).containsExactly(ownedButLeft.id)
            assertThat(result[0].ownerSessionId).isEqualTo(sessionA)
            assertThat(result[0].players.keys).containsOnly(PlayerId(sessionB.value))
        }

    @Test
    fun `findBySessionId does not duplicate when session is both owner and player`() =
        runTest {
            val ownedAndJoined = inProgressLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(ownedAndJoined)

            val result = repo.findBySessionId(sessionA)

            assertThat(result.map { it.id }).containsExactly(ownedAndJoined.id)
        }

    @Test
    fun `delete removes the lobby and cascades to players and entries`() =
        runTest {
            val lobby = inProgressLobby(id = LobbyId.generate())
            repo.save(lobby)

            repo.delete(lobby.id)

            assertThat(repo.findById(lobby.id)).isNull()
            assertThat(countChildRows("lobby_players", lobby.id)).isEqualTo(0)
            assertThat(countChildRows("lobby_cell_entries", lobby.id)).isEqualTo(0)
        }

    @Test
    fun `mutate read-modify-writes new state and returns it`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)
            val newcomer = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(30))

            val mutated =
                repo.mutate(lobby.id) { current ->
                    current.copy(players = current.players + (newcomer.playerId to newcomer))
                }

            assertThat(mutated).isNotNull()
            assertThat(mutated!!.players).hasSize(2)
            assertThat(repo.findById(lobby.id)).isEqualTo(mutated)
        }

    @Test
    fun `mutate returning null atomically deletes the lobby`() =
        runTest {
            val lobby = inProgressLobby(id = LobbyId.generate())
            repo.save(lobby)

            val result = repo.mutate(lobby.id) { null }

            assertThat(result).isNull()
            assertThat(repo.findById(lobby.id)).isNull()
            assertThat(countChildRows("lobby_players", lobby.id)).isEqualTo(0)
            assertThat(countChildRows("lobby_cell_entries", lobby.id)).isEqualTo(0)
        }

    @Test
    fun `mutate throwing rolls back and leaves the lobby unchanged`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate())
            repo.save(lobby)

            val boom =
                runCatching {
                    repo.mutate(lobby.id) { error("boom") }
                }
            assertThat(boom.isFailure).isTrue()
            assertThat(repo.findById(lobby.id)).isEqualTo(lobby)
        }

    @Test
    fun `mutate returns null when the lobby does not exist`() =
        runTest {
            val result = repo.mutate(LobbyId.generate()) { error("mutator should not run") }
            assertThat(result).isNull()
        }

    // ADR-0098 §2 LOAD-BEARING: relinquish must null owner_user_id in Postgres. The general upsert
    // EXCLUDES owner_user_id from its ON CONFLICT (write-once, ADR-0066), so this can only work via
    // the dedicated UPDATE; a mutate/save round-trip would silently keep the old owner_user_id.
    @Test
    fun `relinquishOwnership nulls owner_user_id and drops the owner seat, persisted through reload`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            val withOther =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it },
                )
            repo.save(withOther)
            val now = baseInstant.plusSeconds(120)

            val outcome = repo.relinquishOwnership(withOther.id, sessionA, userA, now)

            assertThat(outcome).isInstanceOf(RelinquishOutcome.Relinquished::class)
            val returned = (outcome as RelinquishOutcome.Relinquished).lobby
            assertThat(returned.ownerUserId).isNull()
            assertThat(returned.players.keys).containsOnly(PlayerId(sessionB.value))
            // Reload from Postgres proves the owner_user_id clear survived (upsert would have kept it).
            val reloaded = repo.findById(withOther.id)!!
            assertThat(reloaded.ownerUserId).isNull()
            assertThat(reloaded.lastActivityAt).isEqualTo(now)
            assertThat(repo.findActiveByOwnerUser(userA)).isNull()
        }

    @Test
    fun `relinquishOwnership from another device of the owner drops the seat it was joined with`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            val withOther =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it },
                )
            repo.save(withOther)
            val otherDevice = SessionId("0190e3c9-9f88-7a11-8b22-c3d4e5f60718")

            repo.relinquishOwnership(withOther.id, otherDevice, userA, baseInstant.plusSeconds(120))

            assertThat(repo.findById(withOther.id)!!.players.keys).containsOnly(PlayerId(sessionB.value))
        }

    @Test
    fun `relinquishOwnership returns NotOwner when the caller does not own the lobby`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            val withOther =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it },
                )
            repo.save(withOther)

            val outcome = repo.relinquishOwnership(withOther.id, sessionA, null, baseInstant.plusSeconds(120))

            assertThat(outcome).isEqualTo(RelinquishOutcome.NotOwner)
            assertThat(repo.findById(withOther.id)!!.ownerUserId).isEqualTo(userA)
        }

    @Test
    fun `relinquishOwnership returns LobbyNotFound for an unknown lobby`() =
        runTest {
            val outcome = repo.relinquishOwnership(LobbyId.generate(), sessionA, null, baseInstant)
            assertThat(outcome).isEqualTo(RelinquishOutcome.LobbyNotFound)
        }

    // ADR-0055/0098: relinquishing a solo game empties an ownerless lobby -> it is destroyed (findById -> null).
    @Test
    fun `relinquishOwnership destroys the lobby when the owner is the sole player`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val solo = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            repo.save(solo)

            val outcome = repo.relinquishOwnership(solo.id, sessionA, userA, baseInstant.plusSeconds(120))

            assertThat(outcome).isInstanceOf(RelinquishOutcome.Relinquished::class)
            assertThat(repo.findById(solo.id)).isNull()
            assertThat(countChildRows("lobby_players", solo.id)).isEqualTo(0)
        }

    // ADR-0098 §2 (2026-07-08 amendment) LOAD-BEARING: REST relinquish authorizes by owner_user_id and
    // must null it in Postgres despite the upsert's write-once exclusion; a mutate/save would keep it.
    @Test
    fun `relinquishOwnershipByUser nulls owner_user_id by owner userId and drops the owner seat, persisted through reload`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            val withOther =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it },
                )
            repo.save(withOther)
            val now = baseInstant.plusSeconds(120)

            val outcome = repo.relinquishOwnershipByUser(withOther.id, userA, now)

            assertThat(outcome).isInstanceOf(RelinquishOutcome.Relinquished::class)
            val returned = (outcome as RelinquishOutcome.Relinquished).lobby
            assertThat(returned.ownerUserId).isNull()
            assertThat(returned.players.keys).containsOnly(PlayerId(sessionB.value))
            val reloaded = repo.findById(withOther.id)!!
            assertThat(reloaded.ownerUserId).isNull()
            assertThat(reloaded.lastActivityAt).isEqualTo(now)
            assertThat(repo.findActiveByOwnerUser(userA)).isNull()
        }

    @Test
    fun `relinquishOwnershipByUser returns NotOwner when the userId does not own the lobby`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val userB = UserId("22222222-2222-2222-2222-222222222222")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            repo.save(base)

            val outcome = repo.relinquishOwnershipByUser(base.id, userB, baseInstant.plusSeconds(120))

            assertThat(outcome).isEqualTo(RelinquishOutcome.NotOwner)
            assertThat(repo.findById(base.id)!!.ownerUserId).isEqualTo(userA)
        }

    @Test
    fun `relinquishOwnershipByUser returns NotOwner on an already-ownerless lobby`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val ownerless = inProgressLobby(id = LobbyId.generate(), owner = SessionId.ANON, ownerUserId = null)
            repo.save(ownerless)

            val outcome = repo.relinquishOwnershipByUser(ownerless.id, userA, baseInstant.plusSeconds(120))

            assertThat(outcome).isEqualTo(RelinquishOutcome.NotOwner)
            assertThat(repo.findById(ownerless.id)!!.ownerUserId).isNull()
        }

    @Test
    fun `relinquishOwnershipByUser returns LobbyNotFound for an unknown lobby`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val outcome = repo.relinquishOwnershipByUser(LobbyId.generate(), userA, baseInstant)
            assertThat(outcome).isEqualTo(RelinquishOutcome.LobbyNotFound)
        }

    // ADR-0055/0098: the REST relinquish of a solo game destroys the lobby (findById -> null).
    @Test
    fun `relinquishOwnershipByUser destroys the lobby when the owner is the sole player`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val solo = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            repo.save(solo)

            val outcome = repo.relinquishOwnershipByUser(solo.id, userA, baseInstant.plusSeconds(120))

            assertThat(outcome).isInstanceOf(RelinquishOutcome.Relinquished::class)
            assertThat(repo.findById(solo.id)).isNull()
            assertThat(countChildRows("lobby_players", solo.id)).isEqualTo(0)
        }

    // ADR-0098 §2 LOAD-BEARING: claim must write owner_user_id in Postgres despite the upsert exclusion.
    @Test
    fun `claimOwnership writes owner_user_id and owner_session_id on an ownerless lobby, persisted through reload`() =
        runTest {
            val userB = UserId("22222222-2222-2222-2222-222222222222")
            // Ownerless in-progress lobby (relinquished/vacated shape): owner_user_id null, sessionB present.
            val base = inProgressLobby(id = LobbyId.generate(), owner = SessionId.ANON, ownerUserId = null)
            val ownerless =
                base.copy(
                    players =
                        mapOf(
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10), userId = userB).let { it.playerId to it },
                        ),
                )
            repo.save(ownerless)
            val now = baseInstant.plusSeconds(200)

            val outcome = repo.claimOwnership(ownerless.id, sessionB, userB, now)

            assertThat(outcome).isInstanceOf(ClaimOutcome.Claimed::class)
            val returned = (outcome as ClaimOutcome.Claimed).lobby
            assertThat(returned.ownerUserId).isEqualTo(userB)
            assertThat(returned.ownerSessionId).isEqualTo(sessionB)
            // Reload proves the owner_user_id write survived (upsert would have dropped it).
            val reloaded = repo.findById(ownerless.id)!!
            assertThat(reloaded.ownerUserId).isEqualTo(userB)
            assertThat(reloaded.ownerSessionId).isEqualTo(sessionB)
            assertThat(reloaded.lastActivityAt).isEqualTo(now)
            assertThat(repo.findActiveByOwnerUser(userB)!!.id).isEqualTo(ownerless.id)
        }

    @Test
    fun `claimOwnership returns AlreadyOwned when the lobby still has an owner`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val userB = UserId("22222222-2222-2222-2222-222222222222")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            val withOther =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10), userId = userB).let { it.playerId to it },
                )
            repo.save(withOther)

            val outcome = repo.claimOwnership(withOther.id, sessionB, userB, baseInstant.plusSeconds(200))

            assertThat(outcome).isEqualTo(ClaimOutcome.AlreadyOwned)
            assertThat(repo.findById(withOther.id)!!.ownerUserId).isEqualTo(userA)
        }

    @Test
    fun `claimOwnership returns NotPresentInLobby when the claimer has no seat`() =
        runTest {
            val userB = UserId("22222222-2222-2222-2222-222222222222")
            val ownerless =
                inProgressLobby(id = LobbyId.generate(), owner = SessionId.ANON, ownerUserId = null)
                    .copy(players = mapOf(Player(sessionA, Pseudonym("Alice"), baseInstant).let { it.playerId to it }))
            repo.save(ownerless)

            val outcome = repo.claimOwnership(ownerless.id, sessionB, userB, baseInstant.plusSeconds(200))

            assertThat(outcome).isEqualTo(ClaimOutcome.NotPresentInLobby)
            assertThat(repo.findById(ownerless.id)!!.ownerUserId).isNull()
        }

    @Test
    fun `eraseSession rule 1 - sole-owner lobby is deleted and children cascade`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)

            val result = repo.eraseSession(sessionA, userId = null)

            assertThat(result.deletedLobbies).isEqualTo(1)
            assertThat(result.vacatedLobbies).isEqualTo(0)
            assertThat(result.removedPlayerships).isEqualTo(0)
            assertThat(result.anonymisedEntries).isEqualTo(0)
            assertThat(repo.findById(lobby.id)).isNull()
            assertThat(countChildRows("lobby_players", lobby.id)).isEqualTo(0)
            assertThat(countChildRows("lobby_cell_entries", lobby.id)).isEqualTo(0)
        }

    @Test
    fun `eraseSession rule 2 - owner with remaining players - lobby is vacated to ownerless`() =
        runTest {
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA)
            val withOthers =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it } +
                            Player(sessionC, Pseudonym("Carol"), baseInstant.plusSeconds(20)).let { it.playerId to it },
                )
            repo.save(withOthers)

            val result = repo.eraseSession(sessionA, userId = null)

            assertThat(result.deletedLobbies).isEqualTo(0)
            assertThat(result.vacatedLobbies).isEqualTo(1)
            assertThat(result.removedPlayerships).isEqualTo(1)
            // Both seeded entries authored by sessionA (Alice) get anonymised.
            assertThat(result.anonymisedEntries).isEqualTo(2)
            val after = repo.findById(withOthers.id)
            assertThat(after).isNotNull()
            // Vacated to ownerless: owner_user_id cleared, owner_session_id points at the anon sentinel.
            assertThat(after!!.ownerUserId).isNull()
            assertThat(after.ownerSessionId).isEqualTo(SessionId.ANON)
            assertThat(after.players.keys.toList()).containsOnly(PlayerId(sessionB.value), PlayerId(sessionC.value))
            // After anonymisation, every entry's sessionId is the ANON sentinel.
            after.game!!.entries.values.forEach {
                assertThat(it.sessionId).isEqualTo(SessionId.ANON)
            }
        }

    // ADR-0098 §3 regression: vacating clears owner_user_id so the erased user cannot linger in findByUserId, and no unconsenting player is conscripted into ownership.
    @Test
    fun `eraseSession rule 2 - owner_user_id is cleared and no longer surfaces the erased user`() =
        runTest {
            val erasedUserId = UserId("77777777-7777-7777-7777-777777777777")
            val remainingUserId = UserId("88888888-8888-8888-8888-888888888888")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = erasedUserId)
            val withOther =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10), userId = remainingUserId).let {
                                it.playerId to
                                    it
                            },
                )
            repo.save(withOther)

            val result = repo.eraseSession(sessionA, erasedUserId)

            assertThat(result.vacatedLobbies).isEqualTo(1)
            val after = repo.findById(withOther.id)
            assertThat(after).isNotNull()
            assertThat(after!!.ownerSessionId).isEqualTo(SessionId.ANON)
            // Vacated, not conscripted: the remaining player is not made owner.
            assertThat(after.ownerUserId).isNull()
            // The erased user's UserId must no longer surface the lobby via the owner arm.
            assertThat(repo.findByUserId(erasedUserId)).isEmpty()
        }

    @Test
    fun `eraseSession rule 3 - non-owner is removed and entries anonymised`() =
        runTest {
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA)
            // Add sessionB as a non-owner member; rewrite the seed entries
            // so one of them is authored by sessionB (so we can assert
            // anonymisation count of exactly 1).
            val withGuest =
                base.copy(
                    players =
                        base.players +
                            Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it },
                    game =
                        base.game!!.copy(
                            entries =
                                mapOf(
                                    Position(0, 0) to CellEntry(sessionA, Letter('B'), baseInstant.plusSeconds(5)),
                                    Position(0, 1) to CellEntry(sessionB, Letter('L'), baseInstant.plusSeconds(6)),
                                ),
                        ),
                )
            repo.save(withGuest)

            val result = repo.eraseSession(sessionB, userId = null)

            assertThat(result.deletedLobbies).isEqualTo(0)
            assertThat(result.vacatedLobbies).isEqualTo(0)
            assertThat(result.removedPlayerships).isEqualTo(1)
            assertThat(result.anonymisedEntries).isEqualTo(1)
            val after = repo.findById(withGuest.id)
            assertThat(after).isNotNull()
            assertThat(after!!.ownerSessionId).isEqualTo(sessionA) // unchanged
            assertThat(after.players.keys.toList()).containsOnly(PlayerId(sessionA.value))
            val anonEntry = after.game!!.entries[Position(0, 1)]
            assertThat(anonEntry).isNotNull()
            assertThat(anonEntry!!.sessionId).isEqualTo(SessionId.ANON)
            // sessionA's entry remains attributed.
            assertThat(after.game!!.entries[Position(0, 0)]!!.sessionId).isEqualTo(sessionA)
        }

    // ADR-0055/0098: erasing the last player of an already-ownerless lobby leaves a ghost -> delete it, children cascade.
    @Test
    fun `eraseSession destroys an ownerless lobby when its last player is erased`() =
        runTest {
            val ownerless =
                inProgressLobby(id = LobbyId.generate(), owner = SessionId.ANON, ownerUserId = null)
                    .copy(players = mapOf(Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10)).let { it.playerId to it }))
            repo.save(ownerless)

            val result = repo.eraseSession(sessionB, userId = null)

            assertThat(result.deletedLobbies).isEqualTo(1)
            assertThat(repo.findById(ownerless.id)).isNull()
            assertThat(countChildRows("lobby_players", ownerless.id)).isEqualTo(0)
        }

    @Test
    fun `eraseSession is idempotent - second call returns all zeros`() =
        runTest {
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)

            val first = repo.eraseSession(sessionA, userId = null)
            val second = repo.eraseSession(sessionA, userId = null)

            assertThat(first.deletedLobbies).isEqualTo(1)
            assertThat(second.deletedLobbies).isEqualTo(0)
            assertThat(second.vacatedLobbies).isEqualTo(0)
            assertThat(second.removedPlayerships).isEqualTo(0)
            assertThat(second.anonymisedEntries).isEqualTo(0)
        }

    @Test
    fun `an account game is neither listed nor erased by its session alone`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val userB = UserId("22222222-2222-2222-2222-222222222222")
            val lobby = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            repo.save(lobby)

            assertThat(repo.findBySessionId(sessionA)).isEmpty()
            assertThat(repo.eraseSession(sessionA, userId = null)).isEqualTo(EraseSessionResult.Empty)
            assertThat(repo.eraseSession(sessionA, userB)).isEqualTo(EraseSessionResult.Empty)
            assertThat(repo.findById(lobby.id)).isNotNull()

            assertThat(repo.eraseSession(sessionA, userA).deletedLobbies).isEqualTo(1)
            assertThat(repo.findById(lobby.id)).isNull()
        }

    @Test
    fun `erasing a guest seat leaves the game to the account that owns it`() =
        runTest {
            val userA = UserId("11111111-1111-1111-1111-111111111111")
            val base = inProgressLobby(id = LobbyId.generate(), owner = sessionA, ownerUserId = userA)
            val guest = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10))
            repo.save(base.copy(players = base.players + (guest.playerId to guest)))

            assertThat(repo.findBySessionId(sessionB).map { it.id }).containsExactly(base.id)
            val result = repo.eraseSession(sessionB, userId = null)

            assertThat(result.removedPlayerships).isEqualTo(1)
            assertThat(result.vacatedLobbies).isEqualTo(0)
            assertThat(repo.findById(base.id)!!.ownerUserId).isEqualTo(userA)
        }

    @Test
    fun `eraseSession returns Empty when the session is in no lobby`() =
        runTest {
            assertThat(repo.eraseSession(sessionA, userId = null).deletedLobbies).isEqualTo(0)
        }

    @Test
    fun `rebindAnonSeats updates only matching anon seats and returns touched lobby ids`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            // Lobby A: sessionA is anon (no userId). Should be rebound.
            val lobbyA = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            // Lobby B: sessionA is already authed (userId != null). Should NOT be touched.
            val lobbyBOwner = Player(sessionA, Pseudonym("Alice"), baseInstant, userId = userId)
            val lobbyB =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(lobbyBOwner.playerId to lobbyBOwner),
                )
            // Lobby C: a different anon session. Should NOT be touched.
            val lobbyC = waitingLobby(id = LobbyId.generate(), owner = sessionB)
            repo.save(lobbyA)
            repo.save(lobbyB)
            repo.save(lobbyC)

            val touched = withConn { conn -> repo.rebindAnonSeats(conn, sessionA, userId, Pseudonym("Isho")) }

            assertThat(touched).isEqualTo(setOf(lobbyA.id))
            val afterA = repo.findById(lobbyA.id)!!
            val seatA = afterA.seatBySession(sessionA)!!
            assertThat(seatA.userId).isEqualTo(userId)
            assertThat(seatA.pseudonym).isEqualTo(Pseudonym("Isho"))
            // Already-authed seat is untouched: pseudonym + userId unchanged.
            val afterB = repo.findById(lobbyB.id)!!
            assertThat(afterB.seatBySession(sessionA)!!.pseudonym).isEqualTo(Pseudonym("Alice"))
            assertThat(afterB.seatBySession(sessionA)!!.userId).isEqualTo(userId)
        }

    @Test
    fun `rebindAnonSeats is idempotent - second call returns empty set`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)

            val first = withConn { conn -> repo.rebindAnonSeats(conn, sessionA, userId, Pseudonym("Isho")) }
            val second = withConn { conn -> repo.rebindAnonSeats(conn, sessionA, userId, Pseudonym("Isho")) }

            assertThat(first).isEqualTo(setOf(lobby.id))
            assertThat(second).isEmpty()
        }

    @Test
    fun `unbindUserSeats reverts authed seats back to anon and returns touched lobby ids`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            // Lobby A: seat carries userId. Should be unbound.
            val authedSeat = Player(sessionA, Pseudonym("Isho"), baseInstant, userId = userId)
            val lobbyA =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            // Lobby B: anon seat with different userId. Should NOT be touched.
            val otherUserId = UserId("22222222-2222-2222-2222-222222222222")
            val otherSeat = Player(sessionB, Pseudonym("Bob"), baseInstant, userId = otherUserId)
            val lobbyB =
                waitingLobby(id = LobbyId.generate(), owner = sessionB).copy(
                    players = mapOf(otherSeat.playerId to otherSeat),
                )
            // Lobby C: pure-anon seat (null userId). Should NOT be touched.
            val lobbyC = waitingLobby(id = LobbyId.generate(), owner = sessionC)
            repo.save(lobbyA)
            repo.save(lobbyB)
            repo.save(lobbyC)

            val touched = withConn { conn -> repo.unbindUserSeats(conn, userId, Pseudonym("Marmotte")) }

            assertThat(touched).isEqualTo(setOf(lobbyA.id))
            val afterA = repo.findById(lobbyA.id)!!
            val seatA = afterA.seatBySession(sessionA)!!
            assertThat(seatA.userId).isEqualTo(null)
            assertThat(seatA.pseudonym).isEqualTo(Pseudonym("Marmotte"))
            // Other user's seat is untouched.
            val afterB = repo.findById(lobbyB.id)!!
            assertThat(afterB.seatBySession(sessionB)!!.userId).isEqualTo(otherUserId)
            assertThat(afterB.seatBySession(sessionB)!!.pseudonym).isEqualTo(Pseudonym("Bob"))
        }

    @Test
    fun `unbindUserSeats is idempotent - second call returns empty set`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val authedSeat = Player(sessionA, Pseudonym("Isho"), baseInstant, userId = userId)
            val lobby =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            repo.save(lobby)

            val first = withConn { conn -> repo.unbindUserSeats(conn, userId, Pseudonym("Marmotte")) }
            val second = withConn { conn -> repo.unbindUserSeats(conn, userId, Pseudonym("Marmotte")) }

            assertThat(first).isEqualTo(setOf(lobby.id))
            assertThat(second).isEmpty()
        }

    @Test
    fun `anonymizeUserSeats clears userId and replaces pseudonym, returns touched lobby ids`() =
        runTest {
            val userId = UserId("33333333-3333-3333-3333-333333333333")
            val authedSeat = Player(sessionA, Pseudonym("Alice"), baseInstant, userId = userId)
            val lobby =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            repo.save(lobby)

            val replacement = Pseudonym("Joueur supprime")
            val touched = withConn { conn -> repo.anonymizeUserSeats(conn, userId, replacement, baseInstant) }

            assertThat(touched).isEqualTo(setOf(lobby.id))
            val seat = repo.findById(lobby.id)!!.seatBySession(sessionA)!!
            assertThat(seat.userId).isNull()
            assertThat(seat.pseudonym).isEqualTo(replacement)
        }

    @Test
    fun `anonymizeUserSeats is idempotent - second call on already-anon seat returns empty set`() =
        runTest {
            val userId = UserId("33333333-3333-3333-3333-333333333333")
            val authedSeat = Player(sessionA, Pseudonym("Alice"), baseInstant, userId = userId)
            val lobby =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            repo.save(lobby)

            val replacement = Pseudonym("Joueur supprime")
            val first = withConn { conn -> repo.anonymizeUserSeats(conn, userId, replacement, baseInstant) }
            val second = withConn { conn -> repo.anonymizeUserSeats(conn, userId, replacement, baseInstant) }

            assertThat(first).isEqualTo(setOf(lobby.id))
            assertThat(second).isEmpty()
        }

    @Test
    fun `a game left long ago that no longer reads does not keep the account from being deleted`() =
        runTest {
            val userId = UserId("33333333-3333-3333-3333-333333333333")
            val seat = Player(sessionA, Pseudonym("Alice"), baseInstant, userId = userId)
            val seated = waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(players = mapOf(seat.playerId to seat))
            val left = inProgressLobby(id = LobbyId.generate())
            val found = left.game!!.copy(lockedPositions = mapOf(Position(0, 0) to PlayerId(userId.value)))
            repo.save(seated)
            repo.save(left.copy(game = found, code = LobbyCode.generate()))
            makeUnreadable(left.id)

            val touched = withConn { conn -> repo.anonymizeUserSeats(conn, userId, Pseudonym("Parti"), baseInstant) }

            assertThat(touched).isEqualTo(setOf(seated.id, left.id))
            assertThat(repo.findById(seated.id)!!.seatBySession(sessionA)!!.userId).isNull()
            assertThat(column(left.id, "game_payload::text")!!.contains(userId.value)).isEqualTo(false)
        }

    @Test
    fun `an owned game that no longer reads is released, or deleted if nobody else is there`() =
        runTest {
            val userId = UserId("33333333-3333-3333-3333-333333333333")
            val shared = inProgressLobby(id = LobbyId.generate()).copy(ownerUserId = userId, ownerSessionId = sessionB)
            val alone = inProgressLobby(id = LobbyId.generate(), ownerUserId = userId)
            for (lobby in listOf(shared, alone)) {
                repo.save(lobby)
                makeUnreadable(lobby.id)
            }

            val touched = withConn { conn -> repo.anonymizeUserSeats(conn, userId, Pseudonym("Parti"), baseInstant) }

            assertThat(touched).isEqualTo(setOf(shared.id, alone.id))
            assertThat(column(shared.id, "coalesce(owner_user_id, owner_session_id)::text")).isEqualTo(SessionId.ANON.value)
            assertThat(column(alone.id, "id")).isNull()
        }

    @Test
    fun `a game that no longer reads does not keep the seat of a deleted account, race or not`() =
        runTest {
            val userId = UserId("33333333-3333-3333-3333-333333333333")
            val bob = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(1), seat = 1)
            val alone = inProgressLobby(id = LobbyId.generate(), ownerUserId = userId)
            val shared = alone.copy(players = alone.players + (bob.playerId to bob))
            val race = shared.copy(id = LobbyId.generate(), code = LobbyCode.generate(), mode = LobbyMode.RACE)
            for (lobby in listOf(shared, race)) {
                repo.save(lobby)
                makeUnreadable(lobby.id)
            }

            val touched = withConn { conn -> repo.anonymizeUserSeats(conn, userId, Pseudonym("Parti"), baseInstant) }

            assertThat(touched).isEqualTo(setOf(shared.id, race.id))
            val names =
                "(SELECT string_agg(pseudonym || coalesce(user_id::text, ''), ',' ORDER BY seat) " +
                    "FROM lobby_players WHERE lobby_id = lobbies.id)"
            for (lobby in listOf(shared, race)) {
                assertThat(column(lobby.id, names)).isEqualTo("Parti,Bob")
                assertThat(column(lobby.id, "game_payload::text")!!.contains(userId.value)).isEqualTo(false)
            }
        }

    @Test
    fun `signing in to one game does not read the others`() =
        runTest {
            val guest = Player(sessionC, Pseudonym("Isho"), baseInstant, seat = 1)
            val (one, other) =
                List(2) { inProgressLobby(LobbyId.generate()).copy(code = LobbyCode.generate()) }
                    .map { it.copy(players = it.players + (guest.playerId to guest)) }
                    .onEach { repo.save(it) }
            makeUnreadable(other.id)
            val account = UserId("44444444-4444-4444-4444-444444444444")

            assertThat(withConn { repo.rebindAnonSeats(it, sessionC, account, guest.pseudonym, only = one.id) }).isEqualTo(setOf(one.id))
        }

    private fun makeUnreadable(id: LobbyId) =
        dataSource.connection.use { conn ->
            conn.prepareStatement("UPDATE lobbies SET game_payload = game_payload - 'puzzle' WHERE id = ?").use { ps ->
                ps.setString(1, id.value)
                ps.executeUpdate()
            }
        }

    private fun column(
        id: LobbyId,
        expression: String,
    ): String? =
        dataSource.connection.use { conn ->
            conn.prepareStatement("SELECT $expression FROM lobbies WHERE id = ?").use { ps ->
                ps.setString(1, id.value)
                ps.executeQuery().use { rs -> if (rs.next()) rs.getString(1) else null }
            }
        }

    @Test
    fun `an account being deleted waits for a seat being taken, and then finds it`() =
        runBlocking<Unit> {
            val account = UserId("44444444-4444-4444-4444-444444444444")
            val lobby = inProgressLobby(LobbyId.generate())
            repo.save(lobby)
            val seat = Player(sessionC, Pseudonym("Isho"), baseInstant, userId = account, seat = 5)
            val asked = "SELECT pg_advisory_xact_lock_shared(hashtext('refused:${account.value}'))"

            coroutineScope {
                lateinit var refused: Deferred<Unit>
                dataSource.connection.use { joining ->
                    joining.autoCommit = false
                    joining.createStatement().use { it.execute(asked) }
                    refused = async(Dispatchers.IO) { repo.refuseAccount(account, baseInstant) }
                    awaitBlockedTransaction()
                    joining
                        .createStatement()
                        .use {
                            it.execute(
                                "INSERT INTO lobby_players VALUES ('${lobby.id.value}', '${sessionC.value}', 'Isho', now(), '${account.value}')",
                            )
                        }
                    joining.commit()
                }
                refused.await()
            }

            assertThat(withConn { repo.anonymizeUserSeats(it, account, Pseudonym("Parti"), baseInstant) }).isEqualTo(setOf(lobby.id))
            assertFailure {
                repo.mutate(
                    lobby.id,
                ) { it.copy(players = mapOf(seat.playerId to seat)) }
            }.isInstanceOf<AccountDeletedException>()
        }

    @Test
    fun `a seat is taken under the lock that the deletion of its account waits for`() =
        runBlocking {
            val account = UserId("44444444-4444-4444-4444-444444444444")
            val lobby = inProgressLobby(LobbyId.generate())
            repo.save(lobby)
            val seat = Player(sessionC, Pseudonym("Isho"), baseInstant, userId = account, seat = 5)

            coroutineScope {
                lateinit var joined: Deferred<Result<Lobby?>>
                dataSource.connection.use { deleting ->
                    deleting.autoCommit = false
                    deleting.createStatement().use { it.execute("SELECT pg_advisory_xact_lock(hashtext('refused:${account.value}'))") }
                    joined =
                        async(
                            Dispatchers.IO,
                        ) { runCatching { repo.mutate(lobby.id) { it.copy(players = it.players + (seat.playerId to seat)) } } }
                    awaitBlockedTransaction()
                    deleting.createStatement().use { it.execute("INSERT INTO refused_accounts VALUES ('${account.value}', now())") }
                    deleting.commit()
                }
                assertThat(joined.await().exceptionOrNull()).isNotNull().isInstanceOf<AccountDeletedException>()
            }
            assertThat(repo.findById(lobby.id)).isEqualTo(lobby)
        }

    @Test
    fun `refreshUserPseudonym updates pseudonym and returns touched ids`() =
        runTest {
            val userId = UserId("44444444-4444-4444-4444-444444444444")
            val authedSeat = Player(sessionA, Pseudonym("Isho"), baseInstant, userId = userId)
            val lobby =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            repo.save(lobby)

            val newPseudonym = Pseudonym("IshoRenamed")
            val touched = withConn { conn -> repo.refreshUserPseudonym(conn, userId, newPseudonym) }

            assertThat(touched).isEqualTo(setOf(lobby.id))
            val seat = repo.findById(lobby.id)!!.seatBySession(sessionA)!!
            assertThat(seat.userId).isEqualTo(userId)
            assertThat(seat.pseudonym).isEqualTo(newPseudonym)
        }

    @Test
    fun `refreshUserPseudonym is idempotent - seat already on new pseudonym returns empty set`() =
        runTest {
            val userId = UserId("44444444-4444-4444-4444-444444444444")
            val authedSeat = Player(sessionA, Pseudonym("Isho"), baseInstant, userId = userId)
            val lobby =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            repo.save(lobby)

            val newPseudonym = Pseudonym("IshoRenamed")
            val first = withConn { conn -> repo.refreshUserPseudonym(conn, userId, newPseudonym) }
            val second = withConn { conn -> repo.refreshUserPseudonym(conn, userId, newPseudonym) }

            assertThat(first).isEqualTo(setOf(lobby.id))
            assertThat(second).isEmpty()
        }

    @Test
    fun `refreshUserPseudonym waits for a lobby being saved, and locks in id order`() {
        val userId = UserId("44444444-4444-4444-4444-444444444444")
        val renamed = Pseudonym("IshoRenamed")

        val players =
            playersAfterWaiting(waitingLobby(LobbyId("AAAAAAAA"), ownerUserId = userId)) { repo.refreshUserPseudonym(it, userId, renamed) }

        assertThat(players.map { it.pseudonym }).containsExactlyInAnyOrder(renamed, Pseudonym("Bob"))
    }

    @Test
    fun `refreshUserPseudonym waits in the same way for a race its player has left`() {
        val racer = UserId("44444444-4444-4444-4444-444444444444")

        playersAfterWaiting(raceLobby(), finisher = racer) { repo.refreshUserPseudonym(it, racer, Pseudonym("IshoRenamed")) }
    }

    @Test
    fun `erasing a session waits in the same way for a race its player has left`() {
        val racer = UserId("44444444-4444-4444-4444-444444444444")
        val race = raceLobby()

        playersAfterWaiting(race, finisher = racer) {
            repo.eraseSession(sessionC, racer)
            setOf(race.id, LobbyId("BBBBBBBB"))
        }

        assertThat(runBlocking { countChildRows("race_grids", race.id) }).isEqualTo(0)
    }

    private fun raceLobby(): Lobby {
        val lobby = inProgressLobby(LobbyId("AAAAAAAA"))
        return lobby.copy(mode = LobbyMode.RACE, game = lobby.game!!.copy(entries = emptyMap(), lockedPositions = emptyMap()))
    }

    @Test
    fun `a sign-in waits for a lobby being saved, and locks in id order`() {
        val userId = UserId("44444444-4444-4444-4444-444444444444")

        val players =
            playersAfterWaiting(waitingLobby(LobbyId("AAAAAAAA"))) { repo.rebindAnonSeats(it, sessionA, userId, Pseudonym("Isho")) }

        assertThat(players.map { it.playerId }).containsExactlyInAnyOrder(PlayerId.of(userId, sessionA), PlayerId.of(null, sessionB))
    }

    @Test
    fun `save persists user_id and findById round-trips it`() =
        runTest {
            val userId = UserId("11111111-1111-1111-1111-111111111111")
            val authedSeat = Player(sessionA, Pseudonym("Isho"), baseInstant, userId = userId)
            val lobby =
                waitingLobby(id = LobbyId.generate(), owner = sessionA).copy(
                    players = mapOf(authedSeat.playerId to authedSeat),
                )
            repo.save(lobby)

            val loaded = repo.findById(lobby.id)!!

            assertThat(loaded.seatBySession(sessionA)!!.userId).isEqualTo(userId)
        }

    @Test
    fun `concurrent mutate calls serialize via FOR UPDATE without lost updates`() {
        // runBlocking on the JVM dispatcher so the two `async` blocks land on
        // distinct OS threads — runTest's virtual scheduler would serialize them.
        runBlocking {
            val lobby = waitingLobby(id = LobbyId.generate(), owner = sessionA)
            repo.save(lobby)

            val bob = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(10))
            val carol = Player(sessionC, Pseudonym("Carol"), baseInstant.plusSeconds(20))

            coroutineScope {
                val a =
                    async(Dispatchers.IO) {
                        repo.mutate(lobby.id) { current ->
                            // Tiny sleep widens the window in which a non-FOR-UPDATE
                            // implementation would lose an update.
                            Thread.sleep(50)
                            current.copy(players = current.players + (bob.playerId to bob))
                        }
                    }
                val b =
                    async(Dispatchers.IO) {
                        repo.mutate(lobby.id) { current ->
                            Thread.sleep(50)
                            current.copy(players = current.players + (carol.playerId to carol))
                        }
                    }
                awaitAll(a, b)
            }

            val loaded = repo.findById(lobby.id)
            assertThat(loaded).isNotNull()
            assertThat(loaded!!.players.keys).containsAtLeast(PlayerId(sessionA.value), PlayerId(sessionB.value), PlayerId(sessionC.value))
            assertThat(loaded.players).hasSize(3)
        }
    }

    @Test
    fun `neither a refused row nor an unreadable one puts its letters in the error, which names the lobby`() {
        val lobby = inProgressLobby(LobbyId.generate()).let { it.copy(game = it.game!!.copy(lockedPositions = emptyMap())) }
        val race =
            lobby.copy(
                id = LobbyId.generate(),
                code = LobbyCode.generate(),
                mode = LobbyMode.RACE,
                game = lobby.game!!.copy(entries = emptyMap()),
            )
        val broken = lobby.copy(id = LobbyId.generate(), code = LobbyCode.generate())
        val database = BlissDatabase(poolName = "game-errors", maxPoolSize = 2, requireUrl = true)
        System.setProperty("DATABASE_URL", pg.jdbcUrl.replace("jdbc:postgresql://", "postgres://${pg.username}:${pg.password}@"))
        val grid =
            "INSERT INTO race_grids (lobby_id, puzzle_id, session_id, pseudonym, seat, joined_at, letters) " +
                "VALUES (?, ?, ?, 'x', ?, now(), CAST(? AS jsonb))"

        fun insert(
            source: DataSource,
            seat: Int,
            letters: String,
        ) = source.connection.use { conn ->
            conn.prepareStatement(grid).use { ps ->
                ps.setString(1, race.id.value)
                ps.setObject(2, race.game!!.puzzle.id)
                ps.setObject(3, UUID.fromString(sessionC.value))
                ps.setInt(4, seat)
                ps.setString(5, letters)
                ps.addBatch()
                ps.executeBatch()
            }
        }
        val errors =
            runBlocking {
                listOf(lobby, race, broken).forEach { repo.save(it) }
                try {
                    database.start()
                    val refused = runCatching { insert(database.dataSource()!!, 9, "[\"SECRET\"]") }
                    insert(dataSource, 1, "[{\"klue\":\"SECRET\"}]")
                    dataSource.connection.use { conn ->
                        conn.createStatement().use {
                            it.executeUpdate("UPDATE lobby_cell_entries SET letter = '7' WHERE lobby_id = '${lobby.id.value}'")
                            it.executeUpdate("UPDATE lobbies SET game_payload = '{\"klue\":\"SECRET\"}' WHERE id = '${broken.id.value}'")
                        }
                    }
                    listOf(
                        refused,
                        runCatching { repo.findRace(race.id) },
                        runCatching { repo.findById(lobby.id) },
                        runCatching { repo.findById(broken.id) },
                    )
                } finally {
                    System.clearProperty("DATABASE_URL")
                    database.stopForTesting()
                }
            }

        errors.forEach { assertThat(it.exceptionOrNull()!!.stackTraceToString()).doesNotContain("SECRET") }
        assertThat(errors.drop(1).map { it.exceptionOrNull()?.message })
            .isEqualTo(listOf(race, lobby, broken).map { "the stored game of lobby ${it.id.value} is unreadable" })
    }

    @Test
    fun `an erasure reads the seat again once it holds the lobby`() =
        runBlocking {
            val account = UserId("33333333-3333-3333-3333-333333333333")
            val name = Pseudonym("Alice")
            val guest = Player(sessionC, name, baseInstant, seat = 1)
            val seated = inProgressLobby(id = LobbyId.generate()).let { it.copy(players = it.players + (guest.playerId to guest)) }
            val leftBehind = inProgressLobby(id = LobbyId.generate(), owner = sessionC, ownerUserId = null)
            val taken =
                listOf<Pair<Lobby, (Lobby) -> Lobby>>(
                    seated to { it.signedIn(sessionC, account, name)!! },
                    leftBehind.copy(players = emptyMap()) to { lobby ->
                        lobby.copy(players = guest.copy(userId = account).let { mapOf(it.playerId to it) })
                    },
                )
            for ((lobby, take) in taken) {
                repo.save(lobby)
                coroutineScope {
                    lateinit var erased: Deferred<EraseSessionResult>
                    val after =
                        repo.mutate(lobby.id) { current ->
                            erased = async(Dispatchers.IO) { repo.eraseSession(sessionC, userId = null) }
                            awaitBlockedTransaction()
                            take(current)
                        }
                    assertThat(erased.await()).isEqualTo(EraseSessionResult.Empty)
                    assertThat(repo.findById(lobby.id)).isEqualTo(after)
                }
            }
        }

    // ---- fixtures ------------------------------------------------------

    /** Runs [move] while Bob joins [lobby], and checks that it holds no later lobby meanwhile; returns the players at the end. */
    private fun playersAfterWaiting(
        lobby: Lobby,
        finisher: UserId? = null,
        move: suspend (Connection) -> Set<LobbyId>,
    ): List<Player> =
        runBlocking {
            val later = lobby.copy(id = LobbyId("BBBBBBBB"), code = LobbyCode.generate())
            val bob = Player(sessionB, Pseudonym("Bob"), baseInstant.plusSeconds(1), seat = 1)
            // Saved in the other order, so that only a sort can lock them in id order.
            listOf(later, lobby).forEach { repo.save(it) }
            if (finisher != null) {
                val left =
                    "INSERT INTO race_grids (lobby_id, puzzle_id, session_id, user_id, pseudonym, seat, joined_at, letters, " +
                        "rank, finished_at) " +
                        "SELECT id, '${lobby.game!!.puzzle.id}', '${sessionC.value}', '${finisher.value}', 'Isho', 2, now(), '[]', 1, now() FROM lobbies"
                dataSource.connection.use { conn -> conn.createStatement().use { it.executeUpdate(left) } }
            }
            coroutineScope {
                lateinit var moved: Deferred<Set<LobbyId>>
                repo.mutate(lobby.id) { current ->
                    moved = async(Dispatchers.IO) { withConn(move) }
                    awaitBlockedTransaction()
                    lockNow(later.id)
                    current.copy(players = current.players + (bob.playerId to bob))
                }
                assertThat(moved.await()).isEqualTo(setOf(lobby.id, later.id))
            }
            repo.findById(lobby.id)!!.playersInJoinOrder()
        }

    private fun awaitBlockedTransaction() =
        dataSource.connection.use { conn ->
            val deadline = System.nanoTime() + 10_000_000_000
            conn.prepareStatement("SELECT 1 FROM pg_locks WHERE NOT granted").use { ps ->
                while (!ps.executeQuery().use { it.next() }) {
                    check(System.nanoTime() < deadline) { "nothing waits for the lock" }
                    Thread.sleep(10)
                }
            }
        }

    /** Fails at once when another transaction holds the lobby. */
    private fun lockNow(id: LobbyId) =
        dataSource.connection.use { conn ->
            conn.prepareStatement("SELECT 1 FROM lobbies WHERE id = ? FOR UPDATE NOWAIT").use { ps ->
                ps.setString(1, id.value)
                ps.executeQuery().close()
            }
        }

    @Test
    fun `the payload of a shared game stays as it was before races`() =
        runTest {
            repo.save(inProgressLobby(id = LobbyId.generate()))

            dataSource.connection.use { conn ->
                val rows = conn.createStatement().executeQuery("SELECT game_payload FROM lobbies").apply { next() }
                assertThat(rows.getString(1).contains("ranksGiven")).isFalse()
            }
        }

    private fun waitingLobby(
        id: LobbyId,
        owner: SessionId = sessionA,
        ownerUserId: UserId? = null,
        lastActivityAt: Instant = baseInstant,
    ): Lobby {
        val ownerPlayer = Player(owner, Pseudonym("Alice"), baseInstant, userId = ownerUserId)
        return Lobby(
            id = id,
            ownerSessionId = owner,
            ownerUserId = ownerUserId,
            players = mapOf(ownerPlayer.playerId to ownerPlayer),
            state = LobbyLifecycleState.WAITING,
            gridConfig = GridConfig(10, 10),
            game = null,
            lastActivityAt = lastActivityAt,
            code = LobbyCode.generate(),
            title = LobbyTitle("Partie test"),
        )
    }

    private fun inProgressLobby(
        id: LobbyId,
        owner: SessionId = sessionA,
        ownerUserId: UserId? = null,
    ): Lobby {
        val ownerPlayer = Player(owner, Pseudonym("Alice"), baseInstant, userId = ownerUserId)
        val puzzle = samplePuzzle()
        val entries =
            mapOf(
                Position(0, 0) to CellEntry(owner, Letter('B'), baseInstant.plusSeconds(5)),
                Position(0, 1) to CellEntry(owner, Letter('L'), baseInstant.plusSeconds(6)),
            )
        return Lobby(
            id = id,
            ownerSessionId = owner,
            ownerUserId = ownerUserId,
            players = mapOf(ownerPlayer.playerId to ownerPlayer),
            state = LobbyLifecycleState.IN_PROGRESS,
            gridConfig = GridConfig(puzzle.width, puzzle.height),
            game =
                GameSession(
                    puzzle = puzzle,
                    entries = entries,
                    startedAt = baseInstant,
                    completedAt = null,
                    lockedPositions = mapOf(Position(0, 0) to ownerPlayer.playerId),
                ),
            lastActivityAt = baseInstant.plusSeconds(60),
            code = LobbyCode.generate(),
            title = LobbyTitle("Vendredi 11 mai"),
        )
    }

    private fun completedLobby(
        id: LobbyId,
        owner: SessionId = sessionA,
    ): Lobby {
        val base = inProgressLobby(id, owner)
        val completedAt = baseInstant.plusSeconds(3600)
        return base.copy(
            state = LobbyLifecycleState.COMPLETED,
            game = base.game!!.copy(completedAt = completedAt),
        )
    }

    // Pre-ADR-0086 write: lockedPositions entry has no lockedBy key (owner was never persisted).
    private fun legacyPayloadWithoutLockedBy(): String =
        """
        {
          "puzzle": {
            "id": "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5b00",
            "title": "Legacy",
            "language": "fr",
            "width": 5,
            "height": 5,
            "cells": [],
            "clues": [],
            "createdAt": "2026-05-11T09:58:00Z"
          },
          "startedAt": "2026-05-11T10:00:00Z",
          "lockedPositions": [ { "row": 0, "column": 0 } ]
        }
        """.trimIndent()

    private fun insertLegacyLobbyRow(
        id: LobbyId,
        ownerUserId: UserId,
        payloadJson: String,
    ) {
        dataSource.connection.use { conn ->
            conn
                .prepareStatement(
                    "INSERT INTO lobbies (id, code, owner_session_id, owner_user_id, state, " +
                        "grid_width, grid_height, game_payload, last_activity_at) " +
                        "VALUES (?, ?, ?, ?, 'IN_PROGRESS', 5, 5, CAST(? AS jsonb), ?)",
                ).use { ps ->
                    ps.setString(1, id.value)
                    ps.setString(2, LobbyCode.generate().value)
                    ps.setObject(3, UUID.fromString(sessionA.value))
                    ps.setObject(4, UUID.fromString(ownerUserId.value))
                    ps.setString(5, payloadJson)
                    ps.setTimestamp(6, Timestamp.from(baseInstant))
                    ps.executeUpdate()
                }
        }
    }

    private fun samplePuzzle(): GamePuzzle {
        val clueId = UUID.fromString("00000000-0000-7000-8000-000000000001")
        return GamePuzzle(
            id = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5b00"),
            title = "Sample",
            language = "fr",
            width = 5,
            height = 5,
            cells =
                listOf(
                    LetterCell(Position(0, 0), Letter('B')),
                    LetterCell(Position(0, 1), Letter('L')),
                    BlockCell(Position(1, 0)),
                    DefinitionCell(
                        Position(2, 0),
                        clues =
                            listOf(
                                GameDefinitionClue(clueId, "Definition text", GameArrow.RIGHT, separators = listOf(1)),
                            ),
                    ),
                ),
            clues =
                listOf(
                    GameClue(
                        id = clueId,
                        direction = GameClueDirection.ACROSS,
                        start = Position(0, 0),
                        length = 2,
                        text = "Across clue",
                    ),
                ),
            createdAt = baseInstant.minusSeconds(120),
        )
    }

    override suspend fun <T> withConn(block: suspend (Connection) -> T): T =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val result = block(conn)
                    conn.commit()
                    result
                } catch (t: Throwable) {
                    conn.rollback()
                    throw t
                }
            }
        }

    private suspend fun countChildRows(
        table: String,
        id: LobbyId,
    ): Int =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.prepareStatement("SELECT COUNT(*) FROM $table WHERE lobby_id = ?").use { ps ->
                    ps.setString(1, id.value)
                    ps.executeQuery().use { rs ->
                        rs.next()
                        rs.getInt(1)
                    }
                }
            }
        }
}
