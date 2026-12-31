package com.bliss.game.domain

import java.time.Duration
import java.time.Instant
import java.util.UUID

data class RaceLetter(
    val letter: Letter,
    val writtenAt: Instant,
)

data class RaceFinish(
    val rank: Int,
    val at: Instant,
) {
    init {
        require(rank >= 1) { "RaceFinish rank must be at least 1, was $rank" }
    }
}

/** The private grid of one racer. [player] is their seat, kept as it was once they have left. */
data class RaceGrid(
    val player: Player,
    val entries: Map<Position, RaceLetter> = emptyMap(),
    val locked: Set<Position> = emptySet(),
    val finish: RaceFinish? = null,
    val gaveUp: Boolean = false,
)

/** What everybody may know of a racer: no letter and no position. */
data class RaceStanding(
    val player: Player,
    val percent: Int,
    val finish: RaceFinish?,
    val gaveUp: Boolean,
    val playing: Boolean,
)

/** What may change who is still playing. */
enum class RaceEvent { FINISH, GIVE_UP, DEPARTURE, ABSENCE, ARRIVAL }

/** Whether [ended], the puzzle of the race to end, lets the host end it: only a race already won may go unnamed. */
fun Lobby.canEndRace(ended: UUID?): Boolean = if (ended == null) state != LobbyLifecycleState.IN_PROGRESS else ended == game?.puzzle?.id

/** A lobby in race mode with the private grids of its current game (ADR-0133); every rule returns a new race, or null when it does not apply. */
data class Race(
    val lobby: Lobby,
    val grids: Map<PlayerId, RaceGrid> = emptyMap(),
) {
    init {
        require(lobby.mode == LobbyMode.RACE) { "A Race needs a lobby in RACE mode" }
        require(lobby.game != null || grids.isEmpty()) { "A race that has not started has no grid" }
    }

    /** Starts the first race, or the next one at any time: the previous grids disappear. [racers] are present and have proved who they are; [ended] names the puzzle of the race to end, required until it is won so that a repeated start never ends the new race. */
    fun start(
        puzzle: GamePuzzle,
        racers: Set<PlayerId>,
        now: Instant,
        ended: UUID? = null,
    ): Race? {
        if (!canStart(racers, ended)) return null
        return Race(
            lobby.copy(
                state = LobbyLifecycleState.IN_PROGRESS,
                game = GameSession(puzzle, emptyMap(), startedAt = now.plus(GET_READY), completedAt = null),
                lastActivityAt = now,
            ),
            lobby.players.filterKeys { it in racers }.mapValues { (_, player) -> RaceGrid(player) },
        )
    }

    /** Whether [start] would work, to know it before asking for a puzzle. */
    fun canStart(
        racers: Set<PlayerId>,
        ended: UUID?,
    ): Boolean = lobby.canEndRace(ended) && lobby.players.keys.count { it in racers } >= MIN_RACERS

    /** Gives a seated player who has proved who they are their grid; nobody enters once the race is won, so there are never more racers than seats. */
    fun enter(playerId: PlayerId): Race? {
        val player = lobby.players[playerId]
        if (lobby.state != LobbyLifecycleState.IN_PROGRESS || player == null || playerId in grids) return null
        return copy(grids = grids + (playerId to RaceGrid(player)))
    }

    /** Writes a letter, or clears it when null, once the race has begun; a locked cell never changes. */
    fun write(
        playerId: PlayerId,
        puzzleId: UUID,
        position: Position,
        letter: Letter?,
        now: Instant,
    ): Race? {
        val grid = grids[playerId]?.takeUnless { it.gaveUp } ?: return null
        val game = lobby.game?.takeIf { it.puzzle.id == puzzleId } ?: return null
        if (now.isBefore(game.startedAt) || position in grid.locked || position !in game.letterCellPositions()) return null
        val entries = if (letter == null) grid.entries - position else grid.entries + (position to RaceLetter(letter, now))
        return copy(lobby = lobby.touched(now), grids = grids + (playerId to grid.copy(entries = entries)))
    }

    /** Locks the letters of [correct] still in place; the last one gives the next rank, and the first rank wins the race. */
    fun lock(
        playerId: PlayerId,
        puzzleId: UUID,
        correct: Map<Position, Letter>,
        now: Instant,
    ): Race? {
        val grid = grids[playerId]?.takeUnless { it.gaveUp } ?: return null
        val game = lobby.game?.takeIf { it.puzzle.id == puzzleId } ?: return null
        val fresh = correct.filter { (position, letter) -> position !in grid.locked && grid.entries[position]?.letter == letter }
        if (fresh.isEmpty()) return null
        val locked = grid.locked + fresh.keys
        if (!locked.containsAll(game.letterCellPositions())) {
            return copy(lobby = lobby.touched(now), grids = grids + (playerId to grid.copy(locked = locked)))
        }
        val rank = game.ranksGiven + 1
        val at = maxOf(now, game.startedAt)
        return Race(
            lobby.copy(
                state = LobbyLifecycleState.COMPLETED,
                game = game.copy(completedAt = game.completedAt ?: at, ranksGiven = rank),
                lastActivityAt = now,
            ),
            grids + (playerId to grid.copy(locked = locked, finish = RaceFinish(rank, at))),
        )
    }

    /** Final for this race: the grid stays as it is until the next one, unless its player leaves. */
    fun giveUp(
        playerId: PlayerId,
        puzzleId: UUID,
        now: Instant,
    ): Race? {
        val grid = grids[playerId]?.takeIf { it.finish == null && !it.gaveUp } ?: return null
        if (lobby.game?.puzzle?.id != puzzleId) return null
        return copy(lobby = lobby.touched(now), grids = grids + (playerId to grid.copy(gaveUp = true)))
    }

    /** The same race once its lobby has become [next]: grids take the name and seat of their player, and go with one who left before finishing. A change of identity is not for here: it would look like a departure. */
    fun after(next: Lobby): Race {
        if (next.game?.puzzle?.id != lobby.game?.puzzle?.id) return Race(next)
        val kept =
            grids.mapNotNull { (id, grid) ->
                // The standings keep their order: someone back after leaving has a new seat, not a new arrival.
                val seated = next.players[id]?.let { grid.copy(player = it.copy(joinedAt = grid.player.joinedAt)) }
                (seated ?: grid.takeIf { it.finish != null })?.let { id to it }
            }
        return Race(next, kept.toMap())
    }

    /** As [Lobby.removing]; the grid goes too, even finished, while the ranks given stay. */
    fun removing(
        playerId: PlayerId,
        newCode: LobbyCode,
        now: Instant,
    ): Race = copy(grids = grids - playerId).after(lobby.removing(playerId, newCode, now))

    fun standings(present: Set<PlayerId>): List<RaceStanding> {
        val game = lobby.game ?: return emptyList()
        return grids.values.sortedWith(compareBy(JOIN_ORDER) { it.player }).map { grid ->
            RaceStanding(
                player = grid.player,
                percent = grid.locked.size * 100 / game.letterCellPositions().size,
                finish = grid.finish,
                gaveUp = grid.gaveUp,
                playing = grid.finish == null && !grid.gaveUp && grid.player.playerId in present,
            )
        }
    }

    /** Whether the host is among [racers], and may thus start the next race. */
    fun hostIsIn(racers: Set<PlayerId>): Boolean =
        lobby.players.values.any { it.playerId in racers && lobby.isCurrentOwner(it.sessionId, it.userId) }

    /** When the next race starts by itself after [event], won or not, given the [current] countdown: an arrival never begins one if the host is there to start. [racers] as for a start. */
    fun nextStartAt(
        current: Instant?,
        event: RaceEvent,
        racers: Set<PlayerId>,
        now: Instant,
    ): Instant? {
        val ready = lobby.hasHost() && lobby.players.keys.count { it in racers } >= MIN_RACERS
        return when {
            lobby.game == null || !ready || standings(racers).any { it.playing } -> null
            event == RaceEvent.ARRIVAL && hostIsIn(racers) -> current
            else -> current ?: now.plus(COUNTDOWN)
        }
    }

    private companion object {
        const val MIN_RACERS = 2
        val GET_READY: Duration = Duration.ofSeconds(3)
        val COUNTDOWN: Duration = Duration.ofSeconds(10)
    }
}
