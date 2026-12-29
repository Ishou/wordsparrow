package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

class SetModeUseCaseTest {
    private val h = Harness()
    private val setMode = SetModeUseCase(h.repo, h.clock)
    private val account = PlayerId.of(userA, sessionA)

    private fun UseCaseOutcome<*>.events(): List<LobbyEvent> = (this as UseCaseOutcome.Success).result.events

    private fun UseCaseOutcome<*>.error(): UseCaseError = (this as UseCaseOutcome.Failure).error

    @Test
    fun `the host chooses the mode in the waiting room, from any of their devices`() =
        runTest {
            val lobby = h.create(sessionA, Samples.alice, userA).value
            h.clock.advance(Duration.ofMinutes(1))

            val outcome = setMode(lobby.id, sessionC, LobbyMode.RACE, userA)

            assertThat(outcome.events()).containsExactly(LobbyEvent.ModeChanged(LobbyMode.RACE))
            assertThat(h.repo.findById(lobby.id)).isEqualTo(lobby.copy(mode = LobbyMode.RACE, lastActivityAt = h.clock.now()))
        }

    @Test
    fun `nobody else chooses the mode, and nobody does once the game has started`() =
        runTest {
            assertThat(setMode(LobbyId.generate(), sessionA, LobbyMode.RACE, userA).error()).isEqualTo(UseCaseError.LobbyNotFound)
            val lobby = h.create(sessionA, Samples.alice, userA).value
            assertThat(setMode(lobby.id, sessionB, LobbyMode.RACE).error()).isEqualTo(UseCaseError.NotOwner)
            assertThat(h.repo.findById(lobby.id)).isEqualTo(lobby)

            h.start(lobby.id, sessionA, userA)
            val started = h.repo.findById(lobby.id)
            assertThat(setMode(lobby.id, sessionA, LobbyMode.RACE, userA).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(h.repo.findById(lobby.id)).isEqualTo(started)
        }

    @Test
    fun `a shared letter never enters a race, and one meant for another puzzle is dropped`() =
        runTest {
            val id = h.create(sessionA, Samples.alice, userA).value.id
            h.start(id, sessionA, userA)
            val current = Samples.puzzle().id
            assertThat(h.update(id, sessionA, account, pPos, Letter('X'), UUID(0, 1)).events()).isEmpty()
            assertThat(h.update(id, sessionA, account, pPos, Letter('X'), current).events()).hasSize(1)

            h.repo.mutate(id) { it.copy(mode = LobbyMode.RACE, game = it.game?.copy(entries = emptyMap())) }
            assertThat(h.update(id, sessionA, account, pPos, Letter('X')).error()).isEqualTo(UseCaseError.InvalidState)
            assertThat(
                h.repo
                    .findById(id)!!
                    .game!!
                    .entries,
            ).isEmpty()
        }
}
