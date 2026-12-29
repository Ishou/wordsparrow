package com.bliss.identity.infrastructure.nats

import com.bliss.identity.application.usecases.ApplySubscriptionChangeUseCase
import com.bliss.identity.application.usecases.SubscriptionChange
import com.bliss.identity.domain.user.UserId
import io.nats.client.Connection
import io.nats.client.JetStreamSubscription
import io.nats.client.Message
import io.nats.client.PushSubscribeOptions
import io.nats.client.api.ConsumerConfiguration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException

/** Applies billing's subscription changes to the user's tier (ADR-0080). One replica listens, the others stand by (ADR-0049). */
class SubscriptionChangedConsumer(
    private val nats: Connection,
    private val applyChange: ApplySubscriptionChangeUseCase,
    private val scope: CoroutineScope,
    private val configuration: ConsumerConfiguration = SubscriptionChangedConsumerConfig.consumerConfiguration(),
    private val retryDelay: (Long) -> Duration = SubscriptionChangedConsumerConfig::retryDelay,
    private val bindInterval: Duration = Duration.ofSeconds(30),
    private val pollWait: Duration = Duration.ofSeconds(1),
) {
    private val log = LoggerFactory.getLogger(javaClass)

    private val json =
        Json {
            ignoreUnknownKeys = true
        }

    @Volatile
    private var job: Job? = null

    @Volatile
    private var subscription: JetStreamSubscription? = null

    fun start(): Job =
        synchronized(this) {
            job?.takeIf { it.isActive } ?: scope.launch(Dispatchers.IO) { listen() }.also { job = it }
        }

    fun stop() {
        job?.cancel()
        job = null
        unsubscribe()
    }

    private suspend fun listen() {
        var nextBind = System.nanoTime()
        try {
            while (currentCoroutineContext().isActive) {
                if (System.nanoTime() - nextBind >= 0) {
                    ensureListening()
                    nextBind = System.nanoTime() + bindInterval.toNanos()
                }
                val sub = subscription
                if (sub == null) delay(pollWait.toMillis()) else nextMessage(sub)?.let { handle(it) }
            }
        } finally {
            unsubscribe()
        }
    }

    // Also re-creates a durable that disappeared while this replica was listening.
    private fun ensureListening() {
        try {
            val consumer = SubscriptionChangedConsumerConfig.ensure(nats, configuration)
            if (subscription != null || consumer.isPushBound) return
            subscription =
                nats.jetStream().subscribe(
                    SUBJECT,
                    PushSubscribeOptions
                        .builder()
                        .bind(true)
                        .stream(STREAM_NAME)
                        .durable(configuration.durable)
                        .build(),
                )
            log.info("event=identity_subscription_changed_consumer_listening durable={}", configuration.durable)
        } catch (e: Exception) {
            log.error("event=identity_subscription_changed_consumer_unavailable durable={}", configuration.durable, e)
        }
    }

    private fun nextMessage(sub: JetStreamSubscription): Message? =
        try {
            sub.nextMessage(pollWait)
        } catch (e: IllegalStateException) {
            // The subscription is closed; the next bind opens another one.
            subscription = null
            null
        } catch (e: InterruptedException) {
            // Only cancellation stops the loop; keeping the flag set would make every later wait fail at once.
            null
        }

    private suspend fun handle(msg: Message) {
        try {
            val event = json.decodeFromString(SubscriptionChangedPayload.serializer(), msg.data.decodeToString())
            applyChange.execute(
                SubscriptionChange(
                    userId = UserId(UUID.fromString(event.userId)),
                    tier = event.tier,
                    status = event.status,
                    changedAt = Instant.parse(event.changedAt),
                ),
            )
            msg.ack()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            log.error("identity_subscription_changed_consume_failed subject={} error={}", msg.subject, e.toString(), e)
            // A nak that cannot be sent must not end the listener; the ack wait then redelivers.
            runCatching { msg.nakWithDelay(retryDelay(msg.metaData().deliveredCount())) }
        }
    }

    private fun unsubscribe() {
        subscription?.let { runCatching { it.unsubscribe() } }
        subscription = null
    }

    companion object {
        const val SUBJECT: String = SubscriptionChangedConsumerConfig.SUBJECT
        const val STREAM_NAME: String = SubscriptionChangedConsumerConfig.STREAM_NAME
        const val DURABLE_NAME: String = SubscriptionChangedConsumerConfig.DURABLE_NAME
    }
}

@Serializable
internal data class SubscriptionChangedPayload(
    val userId: String,
    val tier: String,
    val status: String,
    val changedAt: String,
)
