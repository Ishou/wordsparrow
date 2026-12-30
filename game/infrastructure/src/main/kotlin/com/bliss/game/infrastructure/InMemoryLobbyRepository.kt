package com.bliss.game.infrastructure

import com.bliss.game.application.ports.EraseSessionResult
import com.bliss.game.application.ports.IdleLobbies
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceGrid
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.domain.accountDeleted
import com.bliss.game.domain.creditedTo
import com.bliss.game.domain.signedIn
import com.bliss.game.domain.signedOut
import java.sql.Connection
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

// In-memory adapter; state is lost on restart — acceptable until the Postgres adapter lands.
class InMemoryLobbyRepository(
    private val secrets: InMemorySessionSecretRepository = InMemorySessionSecretRepository(),
) : LobbyRepository,
    RaceRepository {
    private val store: ConcurrentHashMap<LobbyId, Lobby> = ConcurrentHashMap()
    private val locks: ConcurrentHashMap<LobbyId, ReentrantLock> = ConcurrentHashMap()
    private val raceGrids: ConcurrentHashMap<LobbyId, Map<PlayerId, RaceGrid>> = ConcurrentHashMap()

    private fun lockFor(id: LobbyId): ReentrantLock = locks.computeIfAbsent(id) { ReentrantLock() }

    override suspend fun findById(id: LobbyId): Lobby? = store[id]

    // O(n) scan; same trade-off as findWaitingByOwnerSession above. Volume
    // stays small in v1 and a Postgres adapter would index `code`.
    override suspend fun findByCode(code: LobbyCode): Lobby? = store.values.firstOrNull { it.code == code }

    // owner OR member, state != WAITING; ownership survives leave-grace (ADR-0039, 2026-05-13).
    override suspend fun findBySessionId(sessionId: SessionId): List<Lobby> =
        store.values
            .filter {
                it.isReachedBySession(sessionId) && it.state != LobbyLifecycleState.WAITING
            }.sortedByDescending { it.lastActivityAt }

    // owner arm mirrors findBySessionId; ownership survives leave-grace (ADR-0066 amendment 2026-07-05).
    override suspend fun findByUserId(userId: UserId): List<Lobby> =
        store.values
            .filter { lobby ->
                (lobby.ownerUserId == userId || lobby.players.values.any { it.userId == userId }) &&
                    lobby.state != LobbyLifecycleState.WAITING
            }.sortedByDescending { it.lastActivityAt }

    override suspend fun save(lobby: Lobby): Lobby =
        lockFor(lobby.id).withLock {
            store[lobby.id] = lobby
            lobby
        }

    override suspend fun mutate(
        id: LobbyId,
        mutator: (Lobby) -> Lobby?,
    ): Lobby? =
        lockFor(id).withLock {
            val current = store[id] ?: return@withLock null
            val next = mutator(current)
            if (next == null) {
                store.remove(id)
                locks.remove(id)
                raceGrids.remove(id)
                null
            } else {
                store[id] = next
                if (current.mode == LobbyMode.RACE && next.mode == LobbyMode.RACE) raceGrids[id] = raceOf(current).after(next).grids
                next
            }
        }

    override suspend fun mutateRace(
        id: LobbyId,
        mutator: (Race) -> Race?,
    ): Race? =
        lockFor(id).withLock {
            val current = store[id]?.takeIf { it.mode == LobbyMode.RACE } ?: return@withLock null
            mutator(raceOf(current))?.also { next ->
                store[id] = next.lobby
                raceGrids[id] = next.grids
            }
        }

    private fun raceOf(lobby: Lobby): Race = Race(lobby, raceGrids[lobby.id].orEmpty())

    override suspend fun delete(id: LobbyId) {
        lockFor(id).withLock {
            store.remove(id)
            locks.remove(id)
            raceGrids.remove(id)
        }
    }

    // O(n) scan over the lobby map. Acceptable for v1 single-replica (ADR-0018 §3); a Postgres
    // adapter would index (owner_session_id, state) for this lookup. ConcurrentHashMap.values()
    // is weakly consistent — fine: callers re-validate inside mutate() before acting on the result.
    override suspend fun findWaitingByOwnerSession(ownerSessionId: SessionId): Lobby? =
        store.values.firstOrNull { it.ownerSessionId == ownerSessionId && it.state == LobbyLifecycleState.WAITING }

    // Owner seat's userId, not sessionId — the ADR-0083 quota is per signed-in user (see findWaitingByOwnerUser doc).
    override suspend fun findWaitingByOwnerUser(userId: UserId): Lobby? =
        store.values.firstOrNull {
            it.state == LobbyLifecycleState.WAITING && it.seatBySession(it.ownerSessionId)?.userId == userId
        }

    // ADR-0098 §1: sticky active-game quota keyed on ownerUserId; non-terminal (not COMPLETED) counts.
    override suspend fun findActiveByOwnerUser(userId: UserId): Lobby? =
        store.values.firstOrNull {
            it.ownerUserId == userId && it.state != LobbyLifecycleState.COMPLETED
        }

    // ADR-0098 §4: ownerless non-terminal lobbies idle past the cutoff -- the relinquished/RGPD-vacated sweep.
    override suspend fun findIdleOwnerless(cutoff: Instant): List<Lobby> =
        store.values.filter {
            it.ownerUserId == null &&
                it.state != LobbyLifecycleState.COMPLETED &&
                !it.lastActivityAt.isAfter(cutoff)
        }

    override suspend fun findIdleWaiting(cutoff: Instant): List<Lobby> =
        store.values.filter { it.state == LobbyLifecycleState.WAITING && !it.lastActivityAt.isAfter(cutoff) }

    // ADR-0055 amendment 2026-07-09: IN_PROGRESS ghosts idle past 30d -- INACTIVITY, not age.
    override suspend fun findIdleInProgress(cutoff: Instant): List<Lobby> =
        store.values.filter { it.state == LobbyLifecycleState.IN_PROGRESS && !it.lastActivityAt.isAfter(cutoff) }

    // owner arm mirrors findByUserId so an authed-owned COMPLETED lobby is not GC'd after the leave-grace drops the owner seat (ADR-0055/0066).
    override suspend fun findIdleCompleted(cutoff: Instant): List<Lobby> =
        store.values.filter { lobby ->
            lobby.state == LobbyLifecycleState.COMPLETED &&
                !lobby.lastActivityAt.isAfter(cutoff) &&
                lobby.ownerUserId == null &&
                lobby.players.values.none { it.userId != null }
        }

    override suspend fun findIdle(
        kind: IdleLobbies,
        cutoff: Instant,
    ): List<LobbyId> = store.values.filter { kind.covers(it, cutoff) }.map { it.id }

    // RGPD Article 17 erasure (ADR-0039). Snapshot the affected lobby ids first, then
    // process each under its own per-lobby lock so the cascade is atomic per lobby.
    // ConcurrentHashMap.values() is weakly consistent — fine, we re-validate inside
    // the lock and a lobby created after the snapshot cannot reference an erased
    // session (the client cleared its session id before issuing the DELETE).
    override suspend fun eraseSession(
        sessionId: SessionId,
        userId: UserId?,
    ): EraseSessionResult {
        var deletedLobbies = 0
        var vacatedLobbies = 0
        var removedPlayerships = 0
        var anonymisedEntries = 0
        changeGrids { grid ->
            grid.takeUnless { it.player.sessionId == sessionId && (it.player.userId == null || it.player.userId == userId) }
        }
        val targets = store.values.filter { it.seatHeldBy(sessionId, userId) != null || it.isLeftBehindBy(sessionId) }.map { it.id }
        for (id in targets) {
            lockFor(id).withLock {
                val current = store[id] ?: return@withLock
                val seat = current.seatHeldBy(sessionId, userId)
                if (seat == null && !current.isLeftBehindBy(sessionId)) return@withLock
                val ownsLobby =
                    if (seat != null) current.isCurrentOwner(sessionId, userId) else current.isOwnerless() && current.isOwner(sessionId)
                val remaining = if (seat != null) current.players - seat.playerId else current.players
                // Erase empties a lobby nobody will own (sole owner or already-ownerless) -> delete outright (ADR-0055/0098).
                if (remaining.isEmpty() && (ownsLobby || current.isOwnerless())) {
                    store.remove(id)
                    locks.remove(id)
                    raceGrids.remove(id)
                    deletedLobbies += 1
                    return@withLock
                }
                if (seat != null) removedPlayerships += 1
                val newOwnerSession: SessionId
                val newOwnerUserId: UserId?
                if (ownsLobby) {
                    // Rule 2 (ADR-0098 §3): vacate to ownerless - owner_user_id cleared, owner_session_id set to the anon sentinel.
                    vacatedLobbies += 1
                    newOwnerSession = SessionId.ANON
                    newOwnerUserId = null
                } else {
                    // Rule 3: non-owner. Ownership unchanged.
                    newOwnerSession = current.ownerSessionId
                    newOwnerUserId = current.ownerUserId
                }
                val newGame =
                    current.game?.let { game ->
                        var count = 0
                        val rewritten =
                            game.entries.mapValues { (_, entry) ->
                                if (entry.sessionId == sessionId) {
                                    count += 1
                                    entry.copy(sessionId = SessionId.ANON)
                                } else {
                                    entry
                                }
                            }
                        anonymisedEntries += count
                        listOfNotNull(PlayerId.of(null, sessionId), userId?.let { PlayerId.of(it, sessionId) })
                            .filter { it !in remaining }
                            .fold(game.copy(entries = rewritten)) { erased, finder -> erased.creditedTo(finder, PlayerId.ANON) }
                    }
                store[id] =
                    current.copy(
                        players = remaining,
                        ownerSessionId = newOwnerSession,
                        ownerUserId = newOwnerUserId,
                        game = newGame,
                    )
            }
        }
        return EraseSessionResult(deletedLobbies, vacatedLobbies, removedPlayerships, anonymisedEntries)
    }

    override suspend fun rebindAnonSeats(
        conn: Connection,
        anonSessionId: SessionId,
        userId: UserId,
        newPseudonym: Pseudonym,
    ): Set<LobbyId> = moveSeats({ it.signedIn(anonSessionId, userId, newPseudonym) }) { it.signedIn(anonSessionId, userId, newPseudonym) }

    override suspend fun unbindUserSeats(
        conn: Connection,
        userId: UserId,
        anonPseudonym: Pseudonym,
    ): Set<LobbyId> = moveSeats({ it.signedOut(userId, anonPseudonym, secrets::knows) }) { it.signedOut(userId, anonPseudonym) }

    // ADR-0049 user.deleted: the seat stays, under a replacement name and without the account.
    override suspend fun anonymizeUserSeats(
        conn: Connection,
        userId: UserId,
        replacementPseudonym: Pseudonym,
    ): Set<LobbyId> = moveSeats({ it.accountDeleted(userId, replacementPseudonym) }) { it.accountDeleted(userId, replacementPseudonym) }

    // ADR-0049 user.renamed: refresh pseudonym only; no-op rows do not count as touched.
    override suspend fun refreshUserPseudonym(
        conn: Connection,
        userId: UserId,
        newPseudonym: Pseudonym,
    ): Set<LobbyId> {
        val touched = mutableSetOf<LobbyId>()
        val targets =
            store.values
                .filter { lobby -> lobby.players.values.any { it.userId == userId && it.pseudonym != newPseudonym } }
                .map { it.id }
        for (id in targets) {
            lockFor(id).withLock {
                val current = store[id] ?: return@withLock
                if (current.players.values.none { it.userId == userId && it.pseudonym != newPseudonym }) return@withLock
                val newPlayers =
                    current.players.mapValues { (_, player) ->
                        if (player.userId == userId && player.pseudonym != newPseudonym) {
                            player.copy(pseudonym = newPseudonym)
                        } else {
                            player
                        }
                    }
                store[id] = current.copy(players = newPlayers)
                touched += id
            }
        }
        return touched +
            changeGrids { grid ->
                if (grid.player.userId == userId) grid.copy(player = grid.player.copy(pseudonym = newPseudonym)) else grid
            }
    }

    // Every race, whether or not the player still has a seat there.
    private fun changeGrids(change: (RaceGrid) -> RaceGrid?): Set<LobbyId> =
        raceGrids.keys
            .filter { id ->
                lockFor(id).withLock {
                    val before = raceGrids[id].orEmpty()
                    val after = before.values.mapNotNull(change).associateBy { it.player.playerId }
                    if (after != before) raceGrids[id] = after
                    after != before
                }
            }.toSet()

    private fun moveSeats(
        moveRace: (Race) -> Race?,
        move: (Lobby) -> Lobby?,
    ): Set<LobbyId> =
        store.keys
            .filter { id ->
                lockFor(id).withLock {
                    val current = store[id] ?: return@withLock false
                    val race = if (current.mode == LobbyMode.RACE) moveRace(raceOf(current)) else null
                    val next = if (current.mode == LobbyMode.RACE) race?.lobby else move(current)
                    if (next != null) store[id] = next
                    if (race != null) raceGrids[id] = race.grids
                    next != null
                }
            }.toSet()
}
