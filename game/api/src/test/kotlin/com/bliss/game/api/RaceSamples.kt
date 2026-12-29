package com.bliss.game.api

import com.bliss.game.domain.BlockCell
import com.bliss.game.domain.GameClue
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import java.time.Instant
import java.util.UUID

/** A race between Alice, who hosts with an account, and two guests, on a grid of one word: PA. */
internal object RaceSamples {
    val at: Instant = Instant.parse("2026-05-02T15:30:00Z")
    val lobbyId = LobbyId("7gQ2xK9p")
    val alice =
        Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000001"), Pseudonym("Alice"), at, UserId("11111111-1111-4111-8111-111111111111"))
    val bob = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000002"), Pseudonym("Bob"), at.plusSeconds(1), seat = 1)
    val carol = Player(SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000003"), Pseudonym("Carol"), at.plusSeconds(2), seat = 2)
    val word = mapOf(Position(0, 1) to Letter('P'), Position(0, 2) to Letter('A'))

    fun puzzle(id: UUID = UUID(7, 1)) =
        GamePuzzle(
            id = id,
            title = "Petite grille",
            language = "fr",
            width = 5,
            height = 5,
            cells = listOf(BlockCell(Position(0, 0))) + word.map { (position, letter) -> LetterCell(position, letter) },
            clues = listOf(GameClue(UUID(7, 2), GameClueDirection.ACROSS, Position(0, 1), 2, "PA")),
            createdAt = at,
        )

    fun waiting(vararg players: Player = arrayOf(alice, bob)) =
        Lobby(
            id = lobbyId,
            ownerSessionId = alice.sessionId,
            players = players.associateBy { it.playerId },
            state = LobbyLifecycleState.WAITING,
            gridConfig = GridConfig(5, 5),
            game = null,
            lastActivityAt = at,
            code = LobbyCode("A2B3C4"),
            ownerUserId = alice.userId,
            mode = LobbyMode.RACE,
        )

    /** Started at [at], so that a letter is accepted from then on. */
    fun started(vararg players: Player = arrayOf(alice, bob)): Race =
        waiting(*players).let { Race(it).start(puzzle(), it.players.keys, at.minusSeconds(3))!! }

    fun Race.writes(
        player: Player,
        letters: Map<Position, Letter> = word,
        now: Instant = at,
    ): Race = letters.entries.fold(this) { race, (position, letter) -> race.write(player.playerId, puzzleId(), position, letter, now)!! }

    fun Race.finishes(
        player: Player,
        now: Instant = at,
    ): Race = writes(player, now = now).lock(player.playerId, puzzleId(), word, now)!!

    fun Race.puzzleId(): UUID = lobby.game!!.puzzle.id
}
