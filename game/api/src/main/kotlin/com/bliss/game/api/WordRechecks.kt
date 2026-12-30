package com.bliss.game.api

import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.application.usecases.UseCaseOutcome
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** Checks again the words grid has not judged: one series per [K], slower after a while but for as long as somebody is there. */
internal class WordRechecks<K : Any>(
    private val scope: CoroutineScope,
    private val pause: Duration = PAUSE,
    private val waits: (K, String) -> Unit,
) {
    /** Checks still to do at a short pause. */
    private val left = ConcurrentHashMap<K, Int>()

    /** [check] says whether every word is judged. A new need while a series runs gives it its quick tries again. */
    fun ask(
        key: K,
        wait: Duration,
        stillThere: () -> Boolean,
        check: suspend () -> Boolean,
    ) {
        if (left.put(key, QUICK_CHECKS) != null) return
        scope.launch {
            delay(wait)
            var told = false
            while (true) {
                val quick = left.computeIfPresent(key) { _, left -> maxOf(left - 1, 0) } ?: return@launch
                val obstacle = obstacle(check)
                // Once a series: it may go on for as long as grid is down.
                if (obstacle != null && !told) waits(key, obstacle).also { told = true }
                val over = obstacle == null || (quick == 0 && !stillThere())
                if (over && left.remove(key, quick)) return@launch
                delay(if (quick > 0) pause else SLOW_PAUSE)
            }
        }
    }

    /** Why words are still to judge, null when none is. The type only of an error: a message may quote a player's letters (ADR-0133). */
    private suspend fun obstacle(check: suspend () -> Boolean): String? =
        try {
            if (check()) null else "no_answer"
        } catch (cause: CancellationException) {
            throw cause
        } catch (cause: Exception) {
            cause.javaClass.name
        }

    companion object {
        val PAUSE = 5.seconds
        private const val QUICK_CHECKS = 3
        private val SLOW_PAUSE = 30.seconds
    }
}

internal fun UseCaseOutcome<*>.unchecked() = this is UseCaseOutcome.Success && LobbyEvent.WordsUnchecked in result.events

/** Something is settled that this server has not told. */
internal fun UseCaseOutcome<*>.settledBefore() = this is UseCaseOutcome.Success && LobbyEvent.AlreadySettled in result.events

/** The letter was dropped or refused, or its word was found before: the screen that sent it may be behind. */
internal fun UseCaseOutcome<*>.wasBehind() =
    when (this) {
        is UseCaseOutcome.Success -> settledBefore() || result.events.isEmpty()
        is UseCaseOutcome.Failure -> error == UseCaseError.InvalidState
    }
