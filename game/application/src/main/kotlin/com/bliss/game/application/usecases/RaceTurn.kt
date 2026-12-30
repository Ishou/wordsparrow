package com.bliss.game.application.usecases

import com.bliss.game.domain.Lobby
import com.bliss.game.domain.Race

/** Runs the last step of a change to a race, and tells the players about it before any other change of that race is told (ADR-0133 §3). */
fun interface RaceTurn {
    suspend fun run(step: suspend () -> UseCaseOutcome<Race>): UseCaseOutcome<Race>

    companion object {
        val Immediate = RaceTurn { it() }
    }
}

/** Stores a change to the shared grid and tells it before anything else about that lobby is stored or told. */
fun interface LobbyTurn {
    suspend fun run(step: suspend () -> UseCaseOutcome<Lobby>): UseCaseOutcome<Lobby>

    companion object {
        val Immediate = LobbyTurn { it() }
    }
}
