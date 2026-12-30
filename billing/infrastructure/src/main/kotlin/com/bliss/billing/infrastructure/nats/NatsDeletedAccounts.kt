package com.bliss.billing.infrastructure.nats

import com.bliss.billing.application.ports.DeletedAccount
import com.bliss.billing.application.ports.DeletedAccounts
import io.nats.client.JetStreamApiException
import io.nats.client.JetStreamManagement
import io.nats.client.api.MessageInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.time.Instant
import java.util.UUID

/** Reads the stream one message at a time, without a consumer, so nothing the listening api tracks is touched (ADR-0049). */
class NatsDeletedAccounts(
    private val management: JetStreamManagement,
) : DeletedAccounts {
    private val log = LoggerFactory.getLogger(javaClass)
    private val json = Json { ignoreUnknownKeys = true }

    override suspend fun list(): List<DeletedAccount> =
        withContext(Dispatchers.IO) {
            generateSequence(next(1)) { next(it.seq + 1) }.mapNotNull { parse(it) }.toList()
        }

    private fun next(fromSequence: Long): MessageInfo? =
        try {
            management.getNextMessage(UserDeletedConsumerConfig.STREAM_NAME, fromSequence, UserDeletedConsumerConfig.SUBJECT)
        } catch (e: JetStreamApiException) {
            if (e.apiErrorCode == NO_MESSAGE_FOUND) null else throw e
        }

    private fun parse(message: MessageInfo): DeletedAccount? =
        runCatching {
            val event = json.decodeFromString(UserDeletedPayload.serializer(), checkNotNull(message.data).decodeToString())
            DeletedAccount(UUID.fromString(event.userId), event.deletedAt?.let(Instant::parse) ?: checkNotNull(message.time).toInstant())
        }.onFailure { log.warn("event=billing_deletion_unreadable seq={} error={}", message.seq, it::class.simpleName) }.getOrNull()

    private companion object {
        const val NO_MESSAGE_FOUND = 10037
    }
}
