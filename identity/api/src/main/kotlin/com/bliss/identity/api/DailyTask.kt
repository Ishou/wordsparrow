package com.bliss.identity.api

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.slf4j.LoggerFactory
import kotlin.coroutines.cancellation.CancellationException
import kotlin.time.Duration.Companion.hours

private val log = LoggerFactory.getLogger("identity-api")

/** Runs [task] now, then once a day, or an hour after a failure. Every replica runs it, so it must be repeatable. */
fun CoroutineScope.launchDaily(
    name: String,
    task: suspend () -> Int,
): Job =
    launch {
        while (isActive) {
            val wait =
                try {
                    log.info("event=daily_task_done task={} rows={}", name, task())
                    24.hours
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    log.error("event=daily_task_failed task={}", name, e)
                    1.hours
                }
            delay(wait)
        }
    }
