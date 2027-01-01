package com.bliss.game.api.mapper

import assertk.assertThat
import assertk.assertions.contains
import com.bliss.game.api.REST_JSON
import com.bliss.game.api.RaceSamples
import com.bliss.game.api.dto.LobbyResponseDto
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.routes.ROUTE_JSON
import com.bliss.game.api.routes.toFrameOrNull
import com.bliss.game.api.routes.toLobbyStateFrame
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.domain.DefinitionCell
import com.bliss.game.domain.GameArrow
import com.bliss.game.domain.GameDefinitionClue
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Position
import org.junit.jupiter.api.Test
import java.util.UUID

class HyphensOnTheWireTest {
    private val puzzle =
        RaceSamples.puzzle().copy(
            cells =
                listOf(
                    DefinitionCell(
                        Position(0, 0),
                        listOf(
                            GameDefinitionClue(UUID(7, 2), "Reine du tiramisu", GameArrow.RIGHT, separators = listOf(5)),
                            GameDefinitionClue(UUID(7, 3), "Sans trait", GameArrow.DOWN),
                        ),
                    ),
                ),
        )
    private val race =
        RaceSamples.started().lobby.let { it.copy(game = it.game!!.copy(puzzle = puzzle)) }
    private val lobbies = listOf(race, race.copy(mode = LobbyMode.TOGETHER))

    @Test
    fun `the REST answer carries the hyphens, for a shared game as for a race`() {
        for (lobby in lobbies) assertHyphens(REST_JSON.encodeToString(LobbyResponseDto.serializer(), lobby.toResponseDto()))
    }

    @Test
    fun `the snapshot frame carries the hyphens, for a shared game as for a race`() {
        for (lobby in lobbies) assertHyphens(encoded(lobby.toLobbyStateFrame()))
    }

    @Test
    fun `the frame of a started game carries the hyphens`() {
        assertHyphens(encoded(LobbyEvent.GameStarted(race.game!!).toFrameOrNull()!!))
    }

    private fun encoded(frame: ServerToClientFrame) = ROUTE_JSON.encodeToString(ServerToClientFrame.serializer(), frame)

    private fun assertHyphens(json: String) {
        assertThat(json).contains(""""arrow":"right","separators":[5]""")
        assertThat(json).contains(""""arrow":"down","separators":[]""")
    }
}
