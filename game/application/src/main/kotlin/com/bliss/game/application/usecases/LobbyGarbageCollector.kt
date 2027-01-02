package com.bliss.game.application.usecases

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.IdleLobbies
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.LobbyId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.slf4j.Logger
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant

/**
 * Sweeps lobbies whose `lastActivityAt` is older than the state-specific TTL
 * (ADR-0055 GC matrix). Companion to [CreateLobbyUseCase]'s per-session
 * idempotency: idempotency stops the user-visible "create-on-every-click"
 * path; this GC mops up lobbies that linger after a tab close, network drop,
 * crash, or a finished game whose retention window has elapsed.
 *
 * Decoupled from the WebSocket session manager: instead of polling
 * `SessionManager.connectedCount`, every state-changing use case stamps
 * `Lobby.lastActivityAt`. Consequence: a lobby with active sessions but zero
 * frames within the TTL is still evicted — that is intentional. The frontend's
 * heartbeat / reconnect ping will touch the lobby, and a truly silent client
 * is indistinguishable from an abandoned one.
 *
 * ADR-0055 GC matrix (ADR-0098 §4 adds the ownerless row):
 *  - WAITING     → evict after [waitingTtl] (default 24h). Abandoned-lobby cleanup.
 *  - COMPLETED   → evict after [completedTtl] (default 7d). Finished-game retention.
 *  - OWNERLESS   → evict non-terminal `owner_user_id IS NULL` lobbies after [ownerlessTtl]
 *                  (default 7d). Reaps relinquished / RGPD-vacated games so they don't accrue.
 *  - IN_PROGRESS → evict after [inProgressTtl] (default 30d) of INACTIVITY (lastActivityAt).
 *                  An actively-played game keeps touching `lastActivityAt` and never expires;
 *                  this closes the abandoned-owned-in-progress immortal-ghost gap under sticky
 *                  ownership (ADR-0055 amendment 2026-07-09, ADR-0066).
 *
 * Also forgets the secrets of guest sessions left without a seat, after [secretTtl] (default 30d),
 * the deleted accounts it still refuses, after [refusalTtl] (default 1h), and what [sweepGroups] does (ADR-0140).
 */
class LobbyGarbageCollector(
    private val repo: LobbyRepository,
    private val secrets: SessionSecretRepository,
    private val clock: Clock,
    private val sweepGroups: suspend () -> Unit,
    val waitingTtl: Duration = Duration.ofHours(24),
    val completedTtl: Duration = Duration.ofDays(7),
    val ownerlessTtl: Duration = Duration.ofDays(7),
    val inProgressTtl: Duration = Duration.ofDays(30),
    val secretTtl: Duration = Duration.ofDays(30),
    val refusalTtl: Duration = Duration.ofHours(1),
    val sweepInterval: Duration = Duration.ofMinutes(5),
    private val log: Logger = LoggerFactory.getLogger(LobbyGarbageCollector::class.java),
) {
    /**
     * Single-pass sweep. Runs once and returns the total number of lobbies evicted
     * across the WAITING, COMPLETED, and OWNERLESS retention windows. Test-friendly
     * entrypoint: pure suspend, no infinite loop. Production wires this into [run]
     * to call repeatedly.
     */
    suspend fun sweepOnce(): Int {
        val now = clock.now()
        val evicted =
            evictAll(IdleLobbies.WAITING, now.minus(waitingTtl)) +
                evictAll(IdleLobbies.COMPLETED, now.minus(completedTtl)) +
                evictAll(IdleLobbies.OWNERLESS, now.minus(ownerlessTtl)) +
                evictAll(IdleLobbies.IN_PROGRESS, now.minus(inProgressTtl))
        if (evicted > 0) {
            log.info(
                "lobby.gc.evicted count={} waitingTtlHours={} completedTtlDays={} ownerlessTtlDays={} inProgressTtlDays={}",
                evicted,
                waitingTtl.toHours(),
                completedTtl.toDays(),
                ownerlessTtl.toDays(),
                inProgressTtl.toDays(),
            )
        }
        val forgotten = alone("secrets") { secrets.forgetUnseated(now.minus(secretTtl)) } ?: 0
        if (forgotten > 0) log.info("session_secret.gc.forgotten count={} secretTtlDays={}", forgotten, secretTtl.toDays())
        alone("refused_accounts") { repo.forgetRefusedAccounts(now.minus(refusalTtl)) }
        alone("friend_groups") { sweepGroups() }
        return evicted
    }

    private suspend fun evictAll(
        kind: IdleLobbies,
        cutoff: Instant,
    ): Int =
        alone(kind.name) { repo.findIdle(kind, cutoff) }
            .orEmpty()
            .count { id -> alone(kind.name, id) { repo.deleteIdle(id, kind, cutoff) } == true }

    /** Runs one part of a sweep, whose failure stops no other. Errors may quote a stored game: only their type is logged. */
    private suspend fun <T> alone(
        step: String,
        lobbyId: LobbyId? = null,
        run: suspend () -> T,
    ): T? =
        try {
            run()
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (cause: Exception) {
            log.warn("lobby.gc.step_failed step={} lobbyId={} error={}", step, lobbyId?.value, cause.javaClass.simpleName)
            null
        }

    /**
     * Launches the GC loop on [scope] and returns the controlling [Job]. The
     * coroutine runs `sweepOnce()` then suspends for [sweepInterval] until the
     * scope is cancelled. Cancellation propagates through `delay`, so calling
     * `job.cancel()` (or `scope.cancel()`) shuts the GC down cleanly without
     * a busy-wait or unkillable thread.
     */
    fun run(scope: CoroutineScope): Job =
        scope.launch(Dispatchers.Default) {
            log.info(
                "lobby.gc.started waitingTtlHours={} completedTtlDays={} ownerlessTtlDays={} inProgressTtlDays={} sweepIntervalMinutes={}",
                waitingTtl.toHours(),
                completedTtl.toDays(),
                ownerlessTtl.toDays(),
                inProgressTtl.toDays(),
                sweepInterval.toMinutes(),
            )
            while (isActive) {
                try {
                    sweepOnce()
                } catch (cancellation: CancellationException) {
                    throw cancellation
                } catch (cause: Throwable) {
                    // Never let a sweep failure kill the loop — log and continue.
                    log.warn("lobby.gc.sweep_failed error={}", cause.javaClass.simpleName)
                }
                delay(sweepInterval.toMillis())
            }
        }
}
