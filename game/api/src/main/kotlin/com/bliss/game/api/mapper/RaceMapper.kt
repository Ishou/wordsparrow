package com.bliss.game.api.mapper

import com.bliss.game.api.dto.RaceDto
import com.bliss.game.api.dto.RaceStandingDto
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Race
import java.time.Instant

/** What everybody may know of the race, given who is present and when the next one starts; null in the waiting room. */
internal fun Race.toDto(
    present: Set<PlayerId>,
    nextStartAt: Instant?,
): RaceDto? =
    lobby.game?.let {
        RaceDto(
            standings =
                standings(present).map {
                    RaceStandingDto(
                        playerId = it.player.playerId.value,
                        pseudonym = it.player.pseudonym.value,
                        seat = it.player.seat,
                        percent = it.percent,
                        rank = it.finish?.rank,
                        finishedAt = it.finish?.at?.toString(),
                        playing = it.playing,
                        gaveUp = it.gaveUp,
                    )
                },
            nextStartAt = nextStartAt?.toString(),
        )
    }

/** The lobby with the grid of [player] in the fields of a shared game; an empty grid for anybody without one (ADR-0133 §2). */
internal fun Race.seenBy(player: PlayerId?): Lobby {
    val game = lobby.game ?: return lobby
    val own = grids[player] ?: return lobby
    return lobby.copy(
        game =
            game.copy(
                entries = own.entries.mapValues { (_, it) -> CellEntry(own.player.sessionId, it.letter, it.writtenAt) },
                lockedPositions = own.locked.associateWith { own.player.playerId },
            ),
    )
}
