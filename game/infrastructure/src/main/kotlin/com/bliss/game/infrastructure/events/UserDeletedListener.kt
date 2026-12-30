package com.bliss.game.infrastructure.events

import com.bliss.game.application.ports.WebSocketRevocationBroadcaster
import com.bliss.game.domain.UserId
import io.nats.client.Connection
import io.nats.client.Dispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** Every server hears of a deleted account here, while [UserEventSubscribers] handles it on one: each closes the connections it holds. */
class UserDeletedListener(
    private val connection: Connection,
    private val wsRevocation: WebSocketRevocationBroadcaster,
    private val settle: Duration = 1.seconds,
) {
    private val log = LoggerFactory.getLogger(UserDeletedListener::class.java)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val json = Json { ignoreUnknownKeys = true }
    private var dispatcher: Dispatcher? = null

    fun start() {
        dispatcher =
            connection.createDispatcher { msg -> scope.launch { closeConnections(msg.data) } }.also {
                it.subscribe(UserEventSubscribers.SUBJECT_DELETED)
            }
    }

    fun close() {
        dispatcher?.let { runCatching { connection.closeDispatcher(it) } }
        dispatcher = null
        scope.cancel()
    }

    private suspend fun closeConnections(payload: ByteArray) {
        // The seats are renamed first, by whichever server handles the event.
        delay(settle)
        try {
            val event = json.decodeFromString(UserEventSubscribers.UserDeletedPayload.serializer(), payload.decodeToString())
            wsRevocation.disconnectAllForUser(UserId(event.userId))
        } catch (cause: Exception) {
            log.warn("user_deleted_listener_failed cause={}", cause.javaClass.name)
        }
    }
}
