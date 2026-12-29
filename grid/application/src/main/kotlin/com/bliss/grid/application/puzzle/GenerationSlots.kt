package com.bliss.grid.application.puzzle

import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** Who may search for a grid now, whatever its kind: one search per account, and few at once on a server that also answers every reader. */
class GenerationSlots(
    atOnce: Int = 2,
    private val maxWait: Duration = 10.seconds,
) {
    enum class Refusal { ACCOUNT_BUSY, SERVER_BUSY }

    private val accounts = ConcurrentHashMap.newKeySet<UUID>()
    private val places = Semaphore(atOnce)

    /** An account's second call is refused at once; a call that finds no place waits for one up to [maxWait]. */
    suspend fun <T> withSlot(
        ownerId: UUID,
        refused: (Refusal) -> T,
        block: suspend () -> T,
    ): T {
        if (!accounts.add(ownerId)) return refused(Refusal.ACCOUNT_BUSY)
        // Set inside the timeout: a place taken just as the time runs out is still given back.
        var placed = false
        try {
            withTimeoutOrNull(maxWait) {
                places.acquire()
                placed = true
            }
            return if (placed) block() else refused(Refusal.SERVER_BUSY)
        } finally {
            if (placed) places.release()
            accounts.remove(ownerId)
        }
    }

    companion object {
        /** What a refused caller is told to wait before trying again. */
        const val RETRY_AFTER_SECONDS: Int = 20
    }
}
