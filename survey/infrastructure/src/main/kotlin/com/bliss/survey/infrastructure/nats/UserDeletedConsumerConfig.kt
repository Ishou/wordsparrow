package com.bliss.survey.infrastructure.nats

import io.nats.client.Connection
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.ConsumerInfo
import java.time.Duration

/** Durable consumer owned by the listening api (ADR-0049). */
object UserDeletedConsumerConfig {
    const val SUBJECT: String = "wordsparrow.user.deleted"
    const val STREAM_NAME: String = "WORDSPARROW_USER_EVENTS"
    const val DURABLE_NAME: String = "survey-api-user-deleted"

    // Fixed, so a listener keeps receiving after the durable is re-created.
    const val DELIVER_SUBJECT: String = "_DELIVER.survey-api.user-deleted"

    private val RETRY_DELAYS: List<Duration> =
        listOf(
            Duration.ofSeconds(10),
            Duration.ofMinutes(1),
            Duration.ofMinutes(10),
            Duration.ofHours(1),
            Duration.ofHours(6),
            Duration.ofHours(12),
        )

    val MAX_DELIVER: Long = RETRY_DELAYS.size + 1L

    /** Wait before the next attempt; the last one gets the shortest so its dead letter is not held back. */
    fun retryDelay(deliveredCount: Long): Duration = RETRY_DELAYS.getOrElse(deliveredCount.toInt() - 1) { RETRY_DELAYS.first() }

    // No deliver group: NATS accepts one on a live durable but then stops delivering (ADR-0049).
    fun consumerConfiguration(): ConsumerConfiguration =
        ConsumerConfiguration
            .builder()
            .durable(DURABLE_NAME)
            .filterSubject(SUBJECT)
            .ackPolicy(AckPolicy.Explicit)
            .ackWait(Duration.ofSeconds(30))
            .maxDeliver(MAX_DELIVER)
            .deliverSubject(DELIVER_SUBJECT)
            .build()

    /** Creates the durable, or leaves an identical one untouched. */
    fun ensure(
        nats: Connection,
        configuration: ConsumerConfiguration = consumerConfiguration(),
    ): ConsumerInfo = nats.jetStreamManagement().addOrUpdateConsumer(STREAM_NAME, configuration)

    /** Operator-invoked only; the listening api then re-creates the durable, which replays the stream's retention. */
    fun deleteConsumer(nats: Connection) {
        nats.jetStreamManagement().deleteConsumer(STREAM_NAME, DURABLE_NAME)
    }
}
