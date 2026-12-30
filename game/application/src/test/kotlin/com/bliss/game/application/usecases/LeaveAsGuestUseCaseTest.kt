package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test

class LeaveAsGuestUseCaseTest {
    private val account = UserId("33333333-3333-3333-3333-333333333333")
    private val h = Harness()
    private val leave = LeaveAsGuestUseCase(h.repo, h.clock)

    @Test
    fun `the seat of the guest goes, the others and the host stay`() =
        runTest {
            val lobby = h.create(sessionA, alice, account).value
            h.join(lobby.id, sessionB, bob).requireSuccess()

            val left = leave(lobby.id, sessionB)

            assertThat(left.events).containsExactly(LobbyEvent.PlayerLeft(sessionB, PlayerId.of(null, sessionB)))
            assertThat(left.wasHost).isFalse()
            val after = h.repo.findById(lobby.id)!!
            assertThat(after.players.keys).isEqualTo(setOf(PlayerId.of(account, sessionA)))
            assertThat(after.ownerUserId to after.ownerSessionId).isEqualTo(account to sessionA)
        }

    @Test
    fun `nothing happens without a lobby or without a guest seat, even for the session of an account`() =
        runTest {
            val lobby = h.create(sessionA, alice, account).value

            for (left in listOf(leave(LobbyId.generate(), sessionB), leave(lobby.id, sessionB), leave(lobby.id, sessionA))) {
                assertThat(left.events).isEmpty()
                assertThat(left.wasHost).isFalse()
            }
            assertThat(h.repo.findById(lobby.id)).isEqualTo(lobby)
        }

    @Test
    fun `a guest who hosted leaves a lobby without a host, which no longer names them`() =
        runTest {
            val lobby = h.create(sessionA, alice).value
            h.join(lobby.id, sessionB, bob).requireSuccess()
            h.start(lobby.id, sessionA).requireSuccess()

            assertThat(leave(lobby.id, sessionA).wasHost).isTrue()

            assertThat(h.repo.findBySessionId(sessionA)).isEmpty()
            assertThat(h.repo.findById(lobby.id)!!.hasHost()).isFalse()
            assertThat(h.repo.findBySessionId(sessionB).map { it.id }).containsExactly(lobby.id)
        }

    @Test
    fun `a game left by its host account no longer names the session either`() =
        runTest {
            val lobby = h.create(sessionA, alice, account).value
            h.join(lobby.id, sessionB, bob).requireSuccess()
            h.start(lobby.id, sessionA, account).requireSuccess()
            h.relinquishByUser(lobby.id, account).requireSuccess()

            val left = leave(lobby.id, sessionA)

            assertThat(left.events).isEmpty()
            assertThat(left.wasHost).isFalse()
            assertThat(h.repo.findBySessionId(sessionA)).isEmpty()
        }

    @Test
    fun `the last one to leave a lobby without a host takes it away`() =
        runTest {
            val lobby = h.create(sessionA, alice).value

            assertThat(leave(lobby.id, sessionA).events).containsExactly(LobbyEvent.PlayerLeft(sessionA, PlayerId.of(null, sessionA)))
            assertThat(h.repo.findById(lobby.id)).isNull()
        }

    @Test
    fun `a lobby that its host has left asks everybody for the code`() =
        runTest {
            val lobby = h.create(sessionA, alice).value
            h.join(lobby.id, sessionB, bob).requireSuccess()
            leave(lobby.id, sessionA)

            for (session in listOf(sessionA, SessionId.ANON)) {
                val out = h.joinWithCode(lobby.id, session, alice, code = null)
                assertThat((out as UseCaseOutcome.Failure).error).isEqualTo(UseCaseError.WrongCode)
            }
        }
}
