package com.bliss.game.api.mapper

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.game.api.PresencePosition
import com.bliss.game.api.RaceSamples
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.carol
import com.bliss.game.api.RaceSamples.finishes
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.api.dto.CellEntryDto
import com.bliss.game.api.dto.GameSessionDto
import com.bliss.game.api.dto.LockedCellDto
import com.bliss.game.api.dto.RaceDto
import com.bliss.game.api.dto.RaceStandingDto
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.routes.ROUTE_JSON
import com.bliss.game.api.routes.toLobbyStateFrame
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import org.junit.jupiter.api.Test

class RaceMapperTest {
    private val present = setOf(alice.playerId, bob.playerId)

    @Test
    fun `the standings say where everybody is, and when the next race starts`() {
        val race =
            RaceSamples
                .started(alice, bob, carol)
                .finishes(bob, at.plusSeconds(9))
                .giveUp(alice.playerId, RaceSamples.puzzle().id, at)!!

        assertThat(race.toDto(present, at.plusSeconds(19))).isEqualTo(
            RaceDto(
                listOf(
                    RaceStandingDto(alice.playerId.value, "Alice", 0, 0, null, null, playing = false, gaveUp = true),
                    RaceStandingDto(bob.playerId.value, "Bob", 1, 100, 1, "2026-05-02T15:30:09Z", playing = false, gaveUp = false),
                    RaceStandingDto(carol.playerId.value, "Carol", 2, 0, null, null, playing = false, gaveUp = false),
                ),
                nextStartAt = "2026-05-02T15:30:19Z",
            ),
        )
    }

    @Test
    fun `raceState carries no letter, and says null for what is not known yet`() {
        val frame: ServerToClientFrame = ServerToClientFrame.RaceState(RaceSamples.started().writes(bob).toDto(present, null)!!)

        val json = ROUTE_JSON.encodeToString(ServerToClientFrame.serializer(), frame)

        assertThat(json).isEqualTo(
            """{"type":"raceState","race":{"standings":[""" +
                """{"playerId":"${alice.playerId.value}","pseudonym":"Alice","seat":0,"percent":0,""" +
                """"rank":null,"finishedAt":null,"playing":true,"gaveUp":false},""" +
                """{"playerId":"${bob.playerId.value}","pseudonym":"Bob","seat":1,"percent":0,""" +
                """"rank":null,"finishedAt":null,"playing":true,"gaveUp":false}""" +
                """],"nextStartAt":null}}""",
        )
    }

    @Test
    fun `a race that has not started has nothing to show`() {
        assertThat(Race(RaceSamples.waiting()).toDto(present, null)).isNull()
        assertThat(Race(RaceSamples.waiting()).seenBy(bob.playerId)).isEqualTo(RaceSamples.waiting())
    }

    @Test
    fun `everybody sees their own grid, or an empty one`() {
        val race = RaceSamples.started().writes(alice, mapOf(Position(0, 1) to RaceSamples.word.getValue(Position(0, 1)))).finishes(bob)

        val bobs = race.seenBy(bob.playerId).toLobbyStateFrame().game!!
        assertThat(bobs.entries).containsExactly(
            CellEntryDto(bob.sessionId.value, 0, 1, "P", at.toString()),
            CellEntryDto(bob.sessionId.value, 0, 2, "A", at.toString()),
        )
        assertThat(bobs.lockedPositions).containsExactly(LockedCellDto(0, 1, bob.playerId.value), LockedCellDto(0, 2, bob.playerId.value))
        assertThat(
            race
                .seenBy(alice.playerId)
                .toLobbyStateFrame()
                .game!!
                .entries
                .map { it.letter },
        ).containsExactly("P")
        for (nobody in listOf(carol.playerId, null)) {
            val game = race.seenBy(nobody).toLobbyStateFrame().game!!
            assertThat(game.entries).isEmpty()
            assertThat(game.lockedPositions).isEmpty()
        }
    }

    @Test
    fun `snapshots carry the race, and who is there after the win too`() {
        val race = RaceSamples.started().finishes(bob)
        val here = mapOf(bob.sessionId.value to PresencePosition(null, null, null))
        val shown = race.toDto(present, null)

        val games = listOf(race.lobby.toLobbyStateFrame(here, shown).game, race.lobby.toResponseDto(here, shown).game)

        for (game in games) {
            assertThat(game).isNotNull()
            assertThat(game!!.race).isEqualTo(shown)
            assertThat(game.presence.map { it.sessionId }).containsExactly(bob.sessionId.value)
        }
        val shared = ROUTE_JSON.encodeToString(GameSessionDto.serializer(), race.lobby.toLobbyStateFrame(here).game!!)
        assertThat(shared).doesNotContain("\"race\"")
    }
}
