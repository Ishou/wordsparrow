package com.bliss.game.application.usecases

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.LobbyLifecycleState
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
 * Also forgets the secrets of guest sessions left without a seat, after [secretTtl] (default 30d).
 */
class LobbyGarbageCollector(
    private val repo: LobbyRepository,
    private val secrets: SessionSecretRepository,
    private val clock: Clock,
    val waitingTtl: Duration = Duration.ofHours(24),
    val completedTtl: Duration = Duration.ofDays(7),
    val ownerlessTtl: Duration = Duration.ofDays(7),
    val inProgressTtl: Duration = Duration.ofDays(30),
    val secretTtl: Duration = Duration.ofDays(30),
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
        val waitingCutoff = now.minus(waitingTtl)
        val completedCutoff = now.minus(completedTtl)
        val ownerlessCutoff = now.minus(ownerlessTtl)
        val inProgressCutoff = now.minus(inProgressTtl)
        var evicted = 0
        evicted +=
            evictAll(
                candidates = repo.findIdleWaiting(waitingCutoff),
                cutoff = waitingCutoff,
                requiredState = LobbyLifecycleState.WAITING,
            )
        evicted +=
            evictAll(
                candidates = repo.findIdleCompleted(completedCutoff),
                cutoff = completedCutoff,
                requiredState = LobbyLifecycleState.COMPLETED,
                // ADR-0055 amendment: an authed seat exempts; re-checked under the lock so a sign-in racing the scan cannot lose the lobby.
                stillEligible = { lobby -> lobby.players.values.none { it.userId != null } },
            )
        evicted +=
            evictAll(
                candidates = repo.findIdleOwnerless(ownerlessCutoff),
                cutoff = ownerlessCutoff,
                // Guarded by ownership, not a single state (ADR-0098 §4): non-terminal + still ownerless, re-checked so a claim racing the scan cannot lose the lobby.
                requiredState = null,
                stillEligible = { lobby -> lobby.isOwnerless() && lobby.state != LobbyLifecycleState.COMPLETED },
            )
        evicted +=
            evictAll(
                candidates = repo.findIdleInProgress(inProgressCutoff),
                cutoff = inProgressCutoff,
                // INACTIVITY, not age: an actively-played game touches lastActivityAt (ADR-0055 amendment 2026-07-09). Re-checked so a resumed game racing the scan cannot lose the lobby.
                requiredState = LobbyLifecycleState.IN_PROGRESS,
                stillEligible = { lobby -> lobby.state == LobbyLifecycleState.IN_PROGRESS },
            )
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
        val forgotten = secrets.forgetUnseated(now.minus(secretTtl))
        if (forgotten > 0) log.info("session_secret.gc.forgotten count={} secretTtlDays={}", forgotten, secretTtl.toDays())
        return evicted
    }

    private suspend fun evictAll(
        candidates: List<com.bliss.game.domain.Lobby>,
        cutoff: java.time.Instant,
        requiredState: LobbyLifecycleState?,
        stillEligible: (com.bliss.game.domain.Lobby) -> Boolean = { true },
    ): Int {
        var evicted = 0
        for (candidate in candidates) {
            // Re-validate inside mutate(): a player could have joined / written / re-opened
            // between the snapshot scan and the eviction. Only delete (return null) when the
            // lobby still matches [requiredState] (any state when null), still beyond the cutoff and still eligible.
            var deleted = false
            repo.mutate(candidate.id) { current ->
                if ((requiredState == null || current.state == requiredState) &&
                    !current.lastActivityAt.isAfter(cutoff) &&
                    stillEligible(current)
                ) {
                    deleted = true
                    null // delete signal
                } else {
                    current
                }
            }
            if (deleted) evicted++
        }
        return evicted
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
                    log.warn("lobby.gc.sweep_failed cause={}", cause.message, cause)
                }
                delay(sweepInterval.toMillis())
            }
        }
}
