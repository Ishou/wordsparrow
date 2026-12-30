package com.bliss.game.domain

import java.time.Instant

/** As [Lobby.signedIn], with the grid of the guest, even one who has left; null when that session has neither seat nor grid here. */
fun Race.signedIn(
    sessionId: SessionId,
    userId: UserId,
    pseudonym: Pseudonym,
): Race? {
    val guest = PlayerId.of(null, sessionId)
    val next = lobby.signedIn(sessionId, userId, pseudonym) ?: lobby.takeIf { guest in grids } ?: return null
    return moved(next, guest, sessionId, userId, pseudonym)
}

/** As [Lobby.signedOut], with the grid of the account; it stays only if [isProved] knows the session it goes to (ADR-0133 §7). */
fun Race.signedOut(
    userId: UserId,
    pseudonym: Pseudonym,
    isProved: (SessionId) -> Boolean,
): Race? {
    val account = PlayerId(userId.value)
    val sessionId = (lobby.players[account] ?: grids[account]?.player ?: return null).sessionId
    val moved = moved(lobby.signedOut(userId, pseudonym) ?: lobby, account, sessionId, null, pseudonym)
    return if (isProved(sessionId)) moved else moved.copy(grids = moved.grids - PlayerId.of(null, sessionId))
}

/** The seat and the ownership as in a shared game; the grid goes, finished or not. */
fun Race.accountDeleted(
    userId: UserId,
    replacement: Pseudonym,
    now: Instant,
): Race? {
    val account = PlayerId(userId.value)
    val next = lobby.accountDeleted(userId, replacement, now) ?: lobby.takeIf { account in grids } ?: return null
    return Race(next, grids - account)
}

// A finished grid before an unfinished one, the best rank first, then one not given up, then the most words found.
private val BEST_GRID: Comparator<RaceGrid> = compareBy({ it.finish?.rank ?: Int.MAX_VALUE }, { it.gaveUp }, { -it.locked.size })

private fun Race.moved(
    next: Lobby,
    from: PlayerId,
    sessionId: SessionId,
    userId: UserId?,
    pseudonym: Pseudonym,
): Race {
    val to = PlayerId.of(userId, sessionId)
    val kept = listOfNotNull(grids[from], grids[to]).minWithOrNull(BEST_GRID) ?: return copy(lobby = next)
    val player = kept.player.copy(sessionId = sessionId, userId = userId, pseudonym = pseudonym)
    return copy(grids = grids - from + (to to kept.copy(player = player))).after(next)
}
