package com.bliss.grid.infrastructure.events

import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import io.nats.client.JetStream
import io.nats.client.JetStreamSubscription
import io.nats.client.Message
import io.nats.client.PushSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.impl.NatsJetStreamMetaData
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** ADR-0049 durable JetStream push consumer for wordsparrow.user.deleted; erases what grid keeps under the user's id. */
class UserEventSubscribers(
    private val jetStream: JetStream,
    private val eraseUserData: EraseUserDataUseCase,
    private val eraseAgainAfter: Duration = Duration.ofMinutes(2),
    private val clock: Clock = Clock.systemUTC(),
    private val json: Json = Json { ignoreUnknownKeys = true },
) {
    @Serializable
    internal data class UserDeletedPayload(
        val userId: String,
        val deletedAt: String? = null,
        val occurredAt: String? = null,
    )

    private val log = LoggerFactory.getLogger(UserEventSubscribers::class.java)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val subs = mutableListOf<JetStreamSubscription>()

    fun start() {
        subs += subscribe(SUBJECT_DELETED, DURABLE_DELETED, ::onUserDeleted)
    }

    internal fun onUserDeleted(msg: Message) {
        try {
            val event = json.decodeFromString(UserDeletedPayload.serializer(), String(msg.data, Charsets.UTF_8))
            val deleted = eraseUserData.execute(UUID.fromString(event.userId))
            val wait = waitBeforeErasingAgain(msg.metaData())
            log.info("user.deleted processed: userId={} rowsDeleted={} eraseAgainIn={}", event.userId, deleted, wait)
            if (wait == null) msg.ack() else msg.nakWithDelay(wait)
        } catch (e: Throwable) {
            log.error("subscriber handler threw; nak-ing", e)
            msg.nakWithDelay(retryDelay(msg.metaData().deliveredCount()))
        }
    }

    // The account is deleted just after its event, so a grid may still be stored after a first erasure.
    private fun waitBeforeErasingAgain(delivery: NatsJetStreamMetaData): Duration? {
        if (delivery.deliveredCount() > LAST_DELIVERY_TO_ASK_AGAIN) return null
        // The broker's own date: unlike the payload's, it is always there and always valid.
        val age = Duration.between(delivery.timestamp().toInstant(), clock.instant())
        return minOf(eraseAgainAfter - age, eraseAgainAfter).takeIf { it > Duration.ZERO }
    }

    fun close() {
        subs.forEach { runCatching { it.unsubscribe() } }
        scope.cancel()
    }

    private fun subscribe(
        subject: String,
        durable: String,
        handle: (Message) -> Unit,
    ): JetStreamSubscription {
        val opts =
            PushSubscribeOptions
                .builder()
                .durable(durable)
                .deliverGroup(QUEUE_GROUP)
                .configuration(
                    ConsumerConfiguration
                        .builder()
                        .durable(durable)
                        .ackPolicy(AckPolicy.Explicit)
                        .maxDeliver(MAX_DELIVER)
                        .deliverGroup(QUEUE_GROUP)
                        .build(),
                ).build()
        val sub = jetStream.subscribe(subject, QUEUE_GROUP, opts)
        scope.launch {
            while (isActive) {
                runCatching {
                    val msg = sub.nextMessage(Duration.ofSeconds(5))
                    if (msg != null) handle(msg)
                }.onFailure { e ->
                    log.warn("subscriber loop error on {}", subject, e)
                    delay(1_000)
                }
            }
        }
        return sub
    }

    companion object {
        const val SUBJECT_DELETED: String = "wordsparrow.user.deleted"
        private const val DURABLE_DELETED: String = "grid-user-deleted"
        private const val QUEUE_GROUP: String = "grid-user-events"
        private const val MAX_DELIVER: Long = 5

        // Leaves the later erasure and one retry of it, even when clocks disagree.
        private const val LAST_DELIVERY_TO_ASK_AGAIN: Long = MAX_DELIVER - 2

        private val RETRY_DELAYS: List<Duration> =
            listOf(Duration.ofSeconds(10), Duration.ofMinutes(1), Duration.ofMinutes(10), Duration.ofHours(1))

        // The last delivery gets the shortest wait, so that its dead letter is not held back.
        private fun retryDelay(deliveredCount: Long): Duration = RETRY_DELAYS.getOrElse(deliveredCount.toInt() - 1) { RETRY_DELAYS.first() }
    }
}
