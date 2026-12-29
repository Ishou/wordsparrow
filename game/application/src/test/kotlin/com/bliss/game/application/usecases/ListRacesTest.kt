package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.usecases.Samples.aPos
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.SessionId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration

class ListRacesTest {
    private val puzzle = Samples.cluedPuzzle()
    private val h = Harness(puzzle)
    private val a = PlayerId.of(userA, sessionA)
    private val b = PlayerId.of(null, sessionB)
    private val ofSession = ListLobbiesForSession(h.repo, h.repo)
    private val ofUser = ListLobbiesForUser(h.repo, h.repo)

    private suspend fun racing(): LobbyId {
        val id = h.create(sessionA, alice, userA).value.id
        h.join(id, sessionB, bob)
        SetModeUseCase(h.repo, h.clock)(id, sessionA, LobbyMode.RACE, userA)
        StartRaceUseCase(h.repo, h.provider, h.clock).byHost(id, sessionA, userA, null) { setOf(a, b) }
        h.clock.advance(Duration.ofSeconds(3))
        return id
    }

    private suspend fun finish(id: LobbyId) {
        val write = WriteRaceLetterUseCase(h.repo, h.clock, h.wordValidator)
        write(id, sessionB, b, proved = true, pPos, Letter('P')).requireSuccess()
        write(id, sessionB, b, proved = true, aPos, Letter('A')).requireSuccess()
    }

    private suspend fun rowOf(sessionId: SessionId): LobbySummary = ofSession(sessionId).single()

    @Test
    fun `a race shows its reader their own progress, and that they still have it to finish once another has won`() =
        runTest {
            val id = racing()
            assertThat(rowOf(sessionB).stillToFinish).isEqualTo(true)

            finish(id)

            val total = rowOf(sessionB).progress.totalCells
            assertThat(rowOf(sessionB).stillToFinish).isEqualTo(false)
            assertThat(rowOf(sessionB).progress).isEqualTo(LobbyProgress(2, total))
            val late = ofUser(userA).single()
            assertThat(late.state).isEqualTo(LobbyLifecycleState.COMPLETED)
            assertThat(late.stillToFinish).isEqualTo(true)
            assertThat(late.progress).isEqualTo(LobbyProgress(0, total))
        }

    @Test
    fun `nothing is left to finish for one who gave up or waits for the next race`() =
        runTest {
            val id = racing()
            GiveUpRaceUseCase(h.repo, h.clock)(id, a, proved = true, puzzle.id).requireSuccess()
            assertThat(ofUser(userA).single().stillToFinish).isEqualTo(false)

            finish(id)
            h.join
                .invoke(
                    id,
                    sessionC,
                    bob,
                    h.repo
                        .findById(id)!!
                        .code.value,
                    proved = true,
                ).requireSuccess()
            assertThat(rowOf(sessionC).stillToFinish).isEqualTo(false)
            assertThat(rowOf(sessionC).progress.solvedCells).isEqualTo(0)
        }

    @Test
    fun `a host who finished and left still sees their own progress`() =
        runTest {
            val id = racing()
            h.repo.mutate(id) { it.copy(ownerSessionId = sessionB, ownerUserId = null) }
            finish(id)
            h.leave(id, sessionB, b).requireSuccess()

            assertThat(rowOf(sessionB).progress.solvedCells).isEqualTo(2)
            assertThat(rowOf(sessionB).stillToFinish).isEqualTo(false)
        }

    @Test
    fun `a race won during the reading is listed as won`() =
        runTest {
            racing()
            val slow =
                object : LobbyRepository by h.repo {
                    override suspend fun findBySessionId(sessionId: SessionId): List<Lobby> =
                        h.repo.findBySessionId(sessionId).onEach { finish(it.id) }
                }

            val row = ListLobbiesForSession(slow, h.repo)(sessionB).single()

            assertThat(row.state).isEqualTo(LobbyLifecycleState.COMPLETED)
            assertThat(row.stillToFinish).isEqualTo(false)
        }

    @Test
    fun `a race that goes back to the waiting room during the reading is not listed`() =
        runTest {
            racing()
            val slow =
                object : LobbyRepository by h.repo {
                    override suspend fun findBySessionId(sessionId: SessionId): List<Lobby> =
                        h.repo.findBySessionId(sessionId).onEach { h.returnToSalon(it.id, sessionA, userA, puzzle.id).requireSuccess() }
                }

            assertThat(ListLobbiesForSession(slow, h.repo)(sessionB)).isEmpty()
        }

    @Test
    fun `a shared game says nothing of what is left to finish`() =
        runTest {
            val id = h.create(sessionA, alice).value.id
            h.start(id, sessionA)

            assertThat(rowOf(sessionA).stillToFinish).isNull()
        }
}
