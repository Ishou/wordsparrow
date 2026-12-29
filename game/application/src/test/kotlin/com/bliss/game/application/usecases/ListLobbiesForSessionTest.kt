package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyTitle
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant

class ListLobbiesForSessionTest {
    private val baseInstant: Instant = Instant.parse("2026-01-01T00:00:00Z")
    private val gridConfig = GridConfig(5, 5)

    // Defaults to IN_PROGRESS because, per the ADR-0039 amendment of
    // 2026-05-12, WAITING lobbies do not appear in the "Mes parties"
    // listing. Tests that explicitly cover lifecycle filtering pass the
    // state they need.
    private fun lobby(
        id: LobbyId,
        owner: SessionId,
        members: Map<SessionId, Pseudonym> = mapOf(owner to alice),
        state: LobbyLifecycleState = LobbyLifecycleState.IN_PROGRESS,
        lastActivityAt: Instant = baseInstant,
        title: LobbyTitle? = null,
        code: LobbyCode = LobbyCode.generate(),
    ): Lobby {
        val players = members.mapValues { (sid, name) -> Player(sid, name, baseInstant) }
        val game: GameSession? =
            when (state) {
                LobbyLifecycleState.WAITING -> null
                LobbyLifecycleState.IN_PROGRESS ->
                    GameSession(samplePuzzle(), emptyMap<Position, CellEntry>(), baseInstant, null)
                LobbyLifecycleState.COMPLETED ->
                    GameSession(
                        samplePuzzle(),
                        emptyMap<Position, CellEntry>(),
                        baseInstant,
                        baseInstant.plusSeconds(60),
                    )
            }
        return Lobby(
            id = id,
            ownerSessionId = owner,
            players = players.values.associateBy { it.playerId },
            state = state,
            gridConfig = gridConfig,
            game = game,
            lastActivityAt = lastActivityAt,
            code = code,
            title = title,
        )
    }

    private fun samplePuzzle(): GamePuzzle = Samples.puzzle()

    @Test
    fun `returns empty list when the session is in no lobby`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val useCase = ListLobbiesForSession(repo, repo)

            val out = useCase.invoke(sessionA)

            assertThat(out).isEmpty()
        }

    // ADR-0098 §2: the summary carries ownerless so the "Mes parties" card can show a claim affordance.
    @Test
    fun `summary marks an owned lobby ownerless false and a relinquished lobby ownerless true`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val owned =
                lobby(LobbyId.generate(), sessionA, lastActivityAt = baseInstant.plusSeconds(20))
                    .copy(ownerUserId = UserId("11111111-1111-1111-1111-111111111111"))
            val ownerless =
                lobby(LobbyId.generate(), sessionA, lastActivityAt = baseInstant.plusSeconds(10))
                    .copy(ownerUserId = null)
            repo.save(owned)
            repo.save(ownerless)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA).associateBy { it.id }

            assertThat(out.getValue(owned.id).ownerless).isFalse()
            assertThat(out.getValue(ownerless.id).ownerless).isTrue()
        }

    // ADR-0039 amendment 2026-05-12: WAITING lobbies are excluded from the
    // listing because they are "salons d'attente", not "parties". Only
    // IN_PROGRESS and COMPLETED lobbies are returned.
    @Test
    fun `returns IN_PROGRESS and COMPLETED lobbies and excludes WAITING`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val waiting =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    state = LobbyLifecycleState.WAITING,
                    lastActivityAt = baseInstant.plusSeconds(10),
                )
            val inProgress =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    state = LobbyLifecycleState.IN_PROGRESS,
                    lastActivityAt = baseInstant.plusSeconds(20),
                )
            val completed =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    state = LobbyLifecycleState.COMPLETED,
                    lastActivityAt = baseInstant.plusSeconds(30),
                )
            repo.save(waiting)
            repo.save(inProgress)
            repo.save(completed)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(2)
            assertThat(out.map { it.state }).containsExactly(
                LobbyLifecycleState.COMPLETED,
                LobbyLifecycleState.IN_PROGRESS,
            )
        }

    // Explicit guard: a session with one WAITING and one IN_PROGRESS lobby
    // sees only the IN_PROGRESS one in "Mes parties".
    @Test
    fun `excludes WAITING when session has one WAITING and one IN_PROGRESS`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val waiting =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    state = LobbyLifecycleState.WAITING,
                    lastActivityAt = baseInstant.plusSeconds(10),
                )
            val inProgress =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    state = LobbyLifecycleState.IN_PROGRESS,
                    lastActivityAt = baseInstant.plusSeconds(20),
                )
            repo.save(waiting)
            repo.save(inProgress)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(1)
            assertThat(out[0].id).isEqualTo(inProgress.id)
            assertThat(out[0].state).isEqualTo(LobbyLifecycleState.IN_PROGRESS)
        }

    // COMPLETED lobbies remain in the listing so a user can review a
    // finished game from "Mes parties".
    @Test
    fun `returns COMPLETED lobbies`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val completed =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    state = LobbyLifecycleState.COMPLETED,
                    lastActivityAt = baseInstant.plusSeconds(30),
                )
            repo.save(completed)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(1)
            assertThat(out[0].id).isEqualTo(completed.id)
            assertThat(out[0].state).isEqualTo(LobbyLifecycleState.COMPLETED)
        }

    @Test
    fun `orders results by lastActivityAt descending`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val oldest =
                lobby(LobbyId.generate(), sessionA, lastActivityAt = baseInstant.plusSeconds(5))
            val middle =
                lobby(LobbyId.generate(), sessionA, lastActivityAt = baseInstant.plusSeconds(50))
            val newest =
                lobby(LobbyId.generate(), sessionA, lastActivityAt = baseInstant.plusSeconds(500))
            // Save in non-sorted order so the use case has to do the ordering.
            repo.save(middle)
            repo.save(oldest)
            repo.save(newest)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out.map { it.id }).containsExactly(newest.id, middle.id, oldest.id)
        }

    @Test
    fun `summary playerCount equals lobby players size`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val twoPlayer =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    members = mapOf(sessionA to alice, sessionB to bob),
                )
            repo.save(twoPlayer)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(1)
            assertThat(out[0].playerCount).isEqualTo(2)
        }

    @Test
    fun `summary title is null when unset and equals LobbyTitle when set`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val titled =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    lastActivityAt = baseInstant.plusSeconds(100),
                    title = LobbyTitle("Friday night puzzle"),
                )
            val untitled =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    lastActivityAt = baseInstant.plusSeconds(50),
                    title = null,
                )
            repo.save(titled)
            repo.save(untitled)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(2)
            assertThat(out[0].title).isEqualTo(LobbyTitle("Friday night puzzle"))
            assertThat(out[1].title).isNull()
        }

    @Test
    fun `returns only lobbies the queried session is a member of`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val aLobby = lobby(LobbyId.generate(), sessionA)
            val bLobby = lobby(LobbyId.generate(), sessionB)
            // Lobby with both members - sessionA should see it; querying for sessionC must not.
            val sharedLobby =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    members = mapOf(sessionA to alice, sessionB to bob),
                    lastActivityAt = baseInstant.plusSeconds(99),
                )
            repo.save(aLobby)
            repo.save(bLobby)
            repo.save(sharedLobby)

            val forA = ListLobbiesForSession(repo, repo).invoke(sessionA)
            val forC = ListLobbiesForSession(repo, repo).invoke(sessionC)

            assertThat(forA.map { it.id }.toSet()).isEqualTo(setOf(aLobby.id, sharedLobby.id))
            assertThat(forC).isEmpty()
        }

    @Test
    fun `returns lobbies the queried session owns even when not in the players map`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val ownedButNotJoined =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    members = mapOf(sessionB to bob),
                    lastActivityAt = baseInstant.plusSeconds(42),
                )
            repo.save(ownedButNotJoined)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out.map { it.id }).containsExactly(ownedButNotJoined.id)
        }

    @Test
    fun `summary progress reports zero solved cells when no entries are typed`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(lobby(LobbyId.generate(), sessionA))

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(1)
            assertThat(out[0].progress.solvedCells).isEqualTo(0)
            assertThat(out[0].progress.totalCells).isEqualTo(2)
        }

    // lockedPositions — not solvedPositions() — because answer is null on the wire.
    @Test
    fun `summary progress counts server-validated locked positions as solved`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val lobbyId = LobbyId.generate()
            val players = mapOf(Player(sessionA, alice, baseInstant).let { it.playerId to it })
            val game =
                GameSession(
                    Samples.puzzle(),
                    mapOf(
                        pPos to CellEntry(sessionA, Letter('P'), baseInstant),
                    ),
                    baseInstant,
                    null,
                    lockedPositions = mapOf(pPos to PlayerId(sessionA.value)),
                )
            val withEntries =
                Lobby(
                    id = lobbyId,
                    ownerSessionId = sessionA,
                    players = players,
                    state = LobbyLifecycleState.IN_PROGRESS,
                    gridConfig = gridConfig,
                    game = game,
                    lastActivityAt = baseInstant,
                    code = LobbyCode.generate(),
                    title = null,
                )
            repo.save(withEntries)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(1)
            assertThat(out[0].progress.solvedCells).isEqualTo(1)
            assertThat(out[0].progress.totalCells).isEqualTo(2)
        }

    @Test
    fun `summary progress totalCells counts LetterCell instances even when answer is stripped`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val lobbyId = LobbyId.generate()
            val players = mapOf(Player(sessionA, alice, baseInstant).let { it.playerId to it })
            val strippedPuzzle =
                Samples
                    .puzzle()
                    .let { p ->
                        p.copy(
                            cells =
                                p.cells.map { cell ->
                                    if (cell is LetterCell) cell.copy(answer = null) else cell
                                },
                        )
                    }
            val game = GameSession(strippedPuzzle, emptyMap(), baseInstant, null)
            val noAnswers =
                Lobby(
                    id = lobbyId,
                    ownerSessionId = sessionA,
                    players = players,
                    state = LobbyLifecycleState.IN_PROGRESS,
                    gridConfig = gridConfig,
                    game = game,
                    lastActivityAt = baseInstant,
                    code = LobbyCode.generate(),
                    title = null,
                )
            repo.save(noAnswers)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out).hasSize(1)
            assertThat(out[0].progress.solvedCells).isEqualTo(0)
            assertThat(out[0].progress.totalCells).isEqualTo(2)
        }

    @Test
    fun `does not duplicate when the session is both the owner and a player`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val ownedAndJoined =
                lobby(
                    LobbyId.generate(),
                    sessionA,
                    members = mapOf(sessionA to alice, sessionB to bob),
                )
            repo.save(ownedAndJoined)

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out.map { it.id }).containsExactly(ownedAndJoined.id)
        }

    private val accountA = UserId("11111111-1111-1111-1111-111111111111")

    private fun withSeats(
        owner: SessionId,
        ownerUserId: UserId?,
        vararg seats: Player,
    ): Lobby =
        lobby(LobbyId.generate(), owner)
            .copy(players = seats.associateBy { it.playerId }, ownerUserId = ownerUserId)

    @Test
    fun `session summary names players in join order and marks only the caller`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(
                withSeats(
                    sessionB,
                    null,
                    Player(sessionC, Pseudonym("Chloe"), baseInstant.plusSeconds(20)),
                    Player(sessionA, alice, baseInstant.plusSeconds(10)),
                    Player(sessionB, bob, baseInstant),
                ),
            )

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA).single()

            assertThat(out.players).containsExactly(
                LobbySummaryPlayer(bob, self = false),
                LobbySummaryPlayer(alice, self = true),
                LobbySummaryPlayer(Pseudonym("Chloe"), self = false),
            )
            assertThat(out.owned).isFalse()
        }

    @Test
    fun `players who joined at the same instant are listed in session id order`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val seats = listOf(Player(sessionA, alice, baseInstant), Player(sessionB, bob, baseInstant))
            val expected = seats.sortedBy { it.sessionId.value }.map { it.pseudonym }
            repo.save(withSeats(sessionA, null, *seats.toTypedArray()))
            repo.save(withSeats(sessionA, null, *seats.reversed().toTypedArray()))

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out.map { summary -> summary.players.map { it.pseudonym } }).containsExactly(expected, expected)
        }

    @Test
    fun `session summary is owned for a seated owner without an account, and leaves out an account's lobby`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(withSeats(sessionA, null, Player(sessionA, alice, baseInstant)))
            repo.save(withSeats(sessionA, accountA, Player(sessionB, bob, baseInstant)))

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA)

            assertThat(out.map { it.owned }).containsExactly(true)
        }

    @Test
    fun `session summary is not owned once the owner relinquished`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(withSeats(sessionA, null, Player(sessionB, bob, baseInstant)))

            val out = ListLobbiesForSession(repo, repo).invoke(sessionA).single()

            assertThat(out.owned).isFalse()
            assertThat(out.players).containsExactly(LobbySummaryPlayer(bob, self = false))
        }

    @Test
    fun `user summary marks the account seat from any device and tells who owns`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            val accountB = UserId("22222222-2222-2222-2222-222222222222")
            repo.save(
                withSeats(
                    sessionC,
                    accountA,
                    Player(sessionC, alice, baseInstant, accountA),
                    Player(sessionB, bob, baseInstant.plusSeconds(1), accountB),
                ),
            )

            val forOwner = ListLobbiesForUser(repo, repo).invoke(accountA).single()
            val forGuest = ListLobbiesForUser(repo, repo).invoke(accountB).single()

            assertThat(forOwner.owned).isTrue()
            assertThat(forOwner.players.map { it.self }).containsExactly(true, false)
            assertThat(forGuest.owned).isFalse()
            assertThat(forGuest.players.map { it.self }).containsExactly(false, true)
        }

    @Test
    fun `user summary marks nobody when the owner no longer holds a seat`() =
        runTest {
            val repo = InMemoryLobbyRepository()
            repo.save(withSeats(sessionA, accountA, Player(sessionB, bob, baseInstant)))

            val out = ListLobbiesForUser(repo, repo).invoke(accountA).single()

            assertThat(out.owned).isTrue()
            assertThat(out.players).containsExactly(LobbySummaryPlayer(bob, self = false))
        }
}
