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
