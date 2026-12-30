package com.bliss.game.domain

import java.time.Instant

/**
 * The guest seat of [sessionId] becomes the seat of [userId]; `null` when that
 * session holds no guest seat here. An account has one seat (ADR-0066 (e)): if it
 * already has one, the two become one, and nothing either of them did is lost.
 * A game that no account owns stays to be claimed (ADR-0098 §2).
 */
fun Lobby.signedIn(
    sessionId: SessionId,
    userId: UserId,
    pseudonym: Pseudonym,
): Lobby? {
    val guest = players[PlayerId.of(null, sessionId)] ?: return null
    val account =
        players[PlayerId.of(userId, sessionId)]
            ?: return rekeyed(guest, guest.copy(userId = userId, pseudonym = pseudonym))
    // As when joining from a second device, the seat follows the device that comes last.
    val merged = account.copy(sessionId = sessionId, pseudonym = pseudonym)
    val moved = rekeyed(guest, merged)
    return moved.copy(
        ownerSessionId = if (ownerUserId == userId) sessionId else ownerSessionId,
        game = moved.game?.writtenBy(account.sessionId, sessionId),
    )
}

/** The seat of [userId] becomes the guest seat of its device; `null` when that account has no seat here. */
fun Lobby.signedOut(
    userId: UserId,
    pseudonym: Pseudonym,
): Lobby? {
    val account = players.values.firstOrNull { it.userId == userId } ?: return null
    return rekeyed(account, account.copy(userId = null, pseudonym = pseudonym))
}

/** As [signedOut]; in a game the account has left, its words lose their finder. It hosts nothing any more: one it owns is released, without a seat if nobody else has one. */
fun Lobby.accountDeleted(
    userId: UserId,
    replacement: Pseudonym,
    now: Instant,
): Lobby? {
    val account = PlayerId(userId.value)
    val next =
        signedOut(userId, replacement)
            ?: game?.takeIf { account in it.lockedPositions.values }?.let { copy(game = it.creditedTo(account, PlayerId.ANON)) }
    if (ownerUserId != userId) {
        val wasLastHost = isOwnerless() && players[account]?.sessionId == ownerSessionId
        return if (wasLastHost) next?.copy(ownerSessionId = SessionId.ANON) else next
    }
    val released = (next ?: this).relinquishOwner(now).copy(ownerSessionId = SessionId.ANON)
    return if ((players - account).isEmpty()) released.copy(players = emptyMap()) else released
}

/** The seat of [playerId] follows the device that comes last (ADR-0066 (e)), and so do the letters it has written. */
fun Lobby.heldFrom(
    sessionId: SessionId,
    playerId: PlayerId,
): Lobby {
    val seat = players.getValue(playerId)
    return copy(
        players = players + (playerId to seat.copy(sessionId = sessionId)),
        game = game?.writtenBy(seat.sessionId, sessionId),
    )
}

/** This lobby as it may take the place of [before]: null if it newly seats an account that [deleted] names or makes it the owner; a word found by one loses its finder. */
fun Lobby.withoutDeleted(
    before: Lobby?,
    deleted: (Set<UserId>) -> Set<UserId>,
): Lobby? {
    val known = before?.holders().orEmpty()
    val holders = holders() - known
    val finders = finders() - before?.finders().orEmpty() - known
    val named = holders + finders
    val refused = if (named.isEmpty()) emptySet() else deleted(named)
    if (refused.any { it in holders }) return null
    return refused.fold(this) { lobby, finder -> lobby.copy(game = lobby.game?.creditedTo(PlayerId(finder.value), PlayerId.ANON)) }
}

private fun Lobby.holders(): Set<UserId> = players.values.mapNotNull { it.userId }.toSet() + setOfNotNull(ownerUserId)

// A guest is named by their session, which is no account's id.
private fun Lobby.finders(): Set<UserId> =
    game
        ?.lockedPositions
        .orEmpty()
        .values
        .map { UserId(it.value) }
        .toSet()

/** A session holds one seat: another account seated from [sessionId] keeps its seat and its letters, but no device until it comes back; as in [accountDeleted], it is the last host no more. */
fun Lobby.heldOnlyBy(
    playerId: PlayerId,
    sessionId: SessionId,
): Lobby =
    players.values
        .filter { it.sessionId == sessionId && it.userId != null && it.playerId != playerId }
        .fold(this) { lobby, other ->
            val nowhere = SessionId.unheld()
            val host =
                when {
                    ownerSessionId != sessionId -> ownerSessionId
                    isOwnerless() -> SessionId.ANON
                    ownerUserId == other.userId -> nowhere
                    else -> ownerSessionId
                }
            lobby.copy(ownerSessionId = host).heldFrom(nowhere, other.playerId)
        }

private fun Lobby.rekeyed(
    old: Player,
    new: Player,
): Lobby =
    copy(
        players = (players - old.playerId) + (new.playerId to new),
        game = game?.creditedTo(old.playerId, new.playerId),
    )

/** The words that [old] has found become words found by [new]. */
fun GameSession.creditedTo(
    old: PlayerId,
    new: PlayerId,
): GameSession = copy(lockedPositions = lockedPositions.mapValues { (_, finder) -> if (finder == old) new else finder })

private fun GameSession.writtenBy(
    old: SessionId,
    new: SessionId,
): GameSession = copy(entries = entries.mapValues { (_, entry) -> if (entry.sessionId == old) entry.copy(sessionId = new) else entry })
