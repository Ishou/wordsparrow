package com.bliss.billing.infrastructure.nats

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.billing.application.ports.BillingProviderPort
import com.bliss.billing.application.ports.CheckoutUrls
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.EventIdGenerator
import com.bliss.billing.application.ports.ProviderSubscriptionRef
import com.bliss.billing.application.ports.ProviderSubscriptionState
import com.bliss.billing.application.ports.SubscriptionChanged
import com.bliss.billing.application.ports.SubscriptionPublisher
import com.bliss.billing.application.ports.SubscriptionRepository
import com.bliss.billing.application.usecases.HandleUserDeleted
import com.bliss.billing.domain.BillingSource
import com.bliss.billing.domain.Cadence
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import io.nats.client.Connection
import io.nats.client.Nats
import io.nats.client.Options
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.RetentionPolicy
import io.nats.client.api.StorageType
import io.nats.client.api.StreamConfiguration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.GenericContainer
import org.testcontainers.containers.wait.strategy.Wait
import org.testcontainers.utility.DockerImageName
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CopyOnWriteArrayList

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class UserDeletedConsumerTest {
    private lateinit var natsContainer: GenericContainer<*>
    private lateinit var nats: Connection
    private val scope = CoroutineScope(SupervisorJob())

    @BeforeAll
    fun startNats() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        natsContainer =
            GenericContainer(DockerImageName.parse("nats:2.10-alpine"))
                .withCommand("-js")
                .withExposedPorts(4222)
                .waitingFor(Wait.forLogMessage(".*Server is ready.*", 1))
        natsContainer.start()
        val url = "nats://${natsContainer.host}:${natsContainer.getMappedPort(4222)}"
        nats =
            Nats.connect(
                Options
                    .Builder()
                    .server(url)
                    .connectionTimeout(Duration.ofSeconds(5))
                    .build(),
            )
        // Create the stream that publishers (identity-api) own in production.
        nats.jetStreamManagement().addStream(
            StreamConfiguration
                .builder()
                .name(UserDeletedConsumer.STREAM_NAME)
                .subjects(UserDeletedConsumer.SUBJECT)
                .retentionPolicy(RetentionPolicy.Limits)
                .storageType(StorageType.Memory)
                .build(),
        )
    }

    @AfterAll
    fun stopNats() {
        if (::nats.isInitialized) nats.close()
        if (::natsContainer.isInitialized) natsContainer.stop()
    }

    @Test
    fun `cancels at the provider and erases the projection then acks exactly once`() =
        runBlocking {
            val durable = uniqueDurable()
            val provider = RecordingProvider()
            val repository = InMemorySubscriptions()
            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_active"))
            val consumer = consumerFor(provider, repository, durable)
            consumer.start()

            publishDeleted(userId)
            awaitUntil { provider.cancelCalls.contains("sub_active") }
            delay(1000)
            consumer.stop()

            assertThat(provider.cancelCalls.toList()).isEqualTo(listOf("sub_active"))
            assertThat(repository.findByUserId(userId)).isNull()
        }

    @Test
    fun `a provider cancel failure is not acked so the event redelivers`() =
        runBlocking {
            val durable = uniqueDurable()
            val provider = RecordingProvider(failRefs = mutableSetOf("sub_fail"))
            val repository = InMemorySubscriptions()
            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_fail"))
            val consumer = consumerFor(provider, repository, durable)
            consumer.start()

            publishDeleted(userId)
            // nak triggers immediate redelivery; observe more than the single first delivery.
            awaitUntil { provider.cancelCalls.size >= 2 }
            consumer.stop()

            val survivor = repository.findByUserId(userId)
            assertThat(survivor).isNotNull()
            assertThat(survivor!!.status).isEqualTo(SubscriptionStatus.PENDING_CANCELLATION)
            assertThat(survivor.externalRef).isEqualTo("sub_fail")
        }

    @Test
    fun `a user with no subscription is acked as a no-op`() =
        runBlocking {
            val durable = uniqueDurable()
            val provider = RecordingProvider()
            val repository = InMemorySubscriptions()
            val consumer = consumerFor(provider, repository, durable)
            consumer.start()

            publishDeleted(UUID.randomUUID())
            delay(2000)
            consumer.stop()

            assertThat(provider.cancelCalls.toList()).isEqualTo(emptyList())
        }

    @Test
    fun `a permanently failing message is dead-lettered after max deliveries`() =
        runBlocking<Unit> {
            val durable = uniqueDurable()
            val provider = RecordingProvider(failRefs = mutableSetOf("sub_poison"))
            val repository = InMemorySubscriptions()
            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_poison"))
            val consumer = consumerFor(provider, repository, durable)
            consumer.start()

            val dlq = ConcurrentLinkedQueue<String>()
            val dlqDispatcher =
                nats.createDispatcher { msg -> dlq += String(msg.data, Charsets.UTF_8) }
            dlqDispatcher.subscribe("${MaxDeliveriesDlqRepublisher.DEFAULT_DLQ_SUBJECT_PREFIX}${UserDeletedConsumer.SUBJECT}")
            val republisher =
                MaxDeliveriesDlqRepublisher(
                    connection = nats,
                    jetStreamManagement = nats.jetStreamManagement(),
                    streamName = UserDeletedConsumer.STREAM_NAME,
                    consumerNames = listOf(durable),
                )
            republisher.start()

            publishDeleted(userId)
            awaitUntil(timeout = Duration.ofSeconds(15)) { dlq.isNotEmpty() }
            consumer.stop()
            republisher.close()
            nats.closeDispatcher(dlqDispatcher)

            assertThat(dlq.any { it.contains(userId.toString()) }).isEqualTo(true)
            assertThat(repository.findByUserId(userId)).isNotNull()
        }

    @Test
    fun `a deletion published before the durable exists is handled once the consumer starts`() =
        runBlocking {
            val provider = RecordingProvider()
            val repository = InMemorySubscriptions()
            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_earlier"))
            publishDeleted(userId)

            val consumer = consumerFor(provider, repository, uniqueDurable())
            consumer.start()
            awaitUntil { provider.cancelCalls.isNotEmpty() }
            consumer.stop()

            assertThat(provider.cancelCalls.toList()).isEqualTo(listOf("sub_earlier"))
        }

    @Test
    fun `NatsDeletedAccounts lists every deletion the stream holds and skips an unreadable one`() =
        runBlocking {
            nats.jetStreamManagement().purgeStream(UserDeletedConsumer.STREAM_NAME)
            val reader = NatsDeletedAccounts(nats.jetStreamManagement())
            assertThat(reader.list()).isEqualTo(emptyList())
            val users = List(3) { UUID.randomUUID() }

            publishDeleted(users[0])
            nats.jetStream().publish(UserDeletedConsumer.SUBJECT, "not json".toByteArray())
            publishDeleted(users[1])
            publishDeleted(users[2])

            assertThat(reader.list().map { it.userId }).isEqualTo(users)
        }

    @Test
    fun `a replayed deletion does not cancel twice`() =
        runBlocking {
            val provider = RecordingProvider()
            val repository = InMemorySubscriptions()
            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_replayed"))
            val consumer = consumerFor(provider, repository, uniqueDurable())
            consumer.start()

            publishDeleted(userId)
            publishDeleted(userId)
            awaitUntil { provider.cancelCalls.isNotEmpty() }
            delay(1000)
            consumer.stop()

            assertThat(provider.cancelCalls.toList()).isEqualTo(listOf("sub_replayed"))
        }

    @Test
    fun `a standby replica takes over when the listening one stops`() =
        runBlocking {
            val durable = uniqueDurable()
            val providers = listOf(RecordingProvider(), RecordingProvider())
            val repository = InMemorySubscriptions()
            val (first, second) = providers.map { consumerFor(it, repository, durable) }
            first.start()
            awaitUntil { isBound(durable) }
            second.start()
            delay(1000)
            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_one"))
            publishDeleted(userId)
            awaitUntil { providers[0].cancelCalls.isNotEmpty() }

            first.stop()
            val laterUserId = UUID.randomUUID()
            repository.save(subscription(laterUserId, "sub_two"))
            publishDeleted(laterUserId)
            awaitUntil { providers[1].cancelCalls.isNotEmpty() }
            second.stop()

            assertThat(providers.map { it.cancelCalls.toList() }).isEqualTo(listOf(listOf("sub_one"), listOf("sub_two")))
        }

    @Test
    fun `a durable deleted under the listener is re-created`() =
        runBlocking {
            val durable = uniqueDurable()
            val provider = RecordingProvider()
            val repository = InMemorySubscriptions()
            val consumer = consumerFor(provider, repository, durable)
            consumer.start()
            awaitUntil { isBound(durable) }
            nats.jetStreamManagement().deleteConsumer(UserDeletedConsumer.STREAM_NAME, durable)

            val userId = UUID.randomUUID()
            repository.save(subscription(userId, "sub_after_loss"))
            publishDeleted(userId)
            awaitUntil { provider.cancelCalls.isNotEmpty() }
            consumer.stop()

            assertThat(provider.cancelCalls.toList()).isEqualTo(listOf("sub_after_loss"))
        }

    private fun isBound(durable: String): Boolean =
        runCatching { nats.jetStreamManagement().getConsumerInfo(UserDeletedConsumer.STREAM_NAME, durable).isPushBound }
            .getOrDefault(false)

    private fun consumerFor(
        provider: BillingProviderPort,
        repository: SubscriptionRepository,
        durable: String,
    ): UserDeletedConsumer {
        val useCase =
            HandleUserDeleted(
                provider = provider,
                repository = repository,
                publisher = RecordingPublisher(),
                clock = Clock { FIXED_NOW },
                eventIds = EventIdGenerator { UUID.randomUUID() },
            )
        return UserDeletedConsumer(
            nats = nats,
            handleUserDeleted = useCase,
            scope = scope,
            configuration = configuration(durable),
            retryDelay = { Duration.ofMillis(50) },
            bindInterval = Duration.ofMillis(300),
            pollWait = Duration.ofMillis(200),
        )
    }

    private fun configuration(durable: String): ConsumerConfiguration =
        ConsumerConfiguration
            .builder(UserDeletedConsumerConfig.consumerConfiguration())
            .durable(durable)
            .deliverSubject("_DELIVER.$durable")
            .ackWait(Duration.ofSeconds(2))
            .build()

    private fun publishDeleted(userId: UUID) {
        val payload = """{"userId":"$userId","deletedAt":"${Instant.parse("2026-06-29T12:00:00Z")}"}"""
        nats.jetStream().publish(UserDeletedConsumer.SUBJECT, payload.toByteArray())
    }

    private suspend fun awaitUntil(
        timeout: Duration = Duration.ofSeconds(5),
        predicate: () -> Boolean,
    ) {
        val deadline = System.nanoTime() + timeout.toNanos()
        while (!predicate() && System.nanoTime() < deadline) {
            delay(50)
        }
    }

    private fun uniqueDurable(): String = "billing-api-test-${UUID.randomUUID().toString().take(8)}"

    private fun subscription(
        userId: UUID,
        externalRef: String,
    ): Subscription =
        Subscription(
            userId = userId,
            tier = Tier.of("supporter"),
            status = SubscriptionStatus.ACTIVE,
            source = BillingSource.MOLLIE,
            externalRef = externalRef,
            periodEnd = Instant.parse("2026-07-29T00:00:00Z"),
        )

    private class RecordingProvider(
        private val failRefs: MutableSet<String> = mutableSetOf(),
    ) : BillingProviderPort {
        val cancelCalls = ConcurrentLinkedQueue<String>()

        override suspend fun createCheckout(
            userId: UUID,
            tier: Tier,
            cadence: Cadence,
            email: String?,
        ): CheckoutUrls = error("unused")

        override suspend fun createSubscription(
            userId: UUID,
            firstPaymentRef: String,
            tier: Tier,
            paidUntil: Instant?,
        ): ProviderSubscriptionState = error("unused")

        override suspend fun fetchByReference(externalRef: String): ProviderSubscriptionState? = null

        override suspend fun fetchCustomerEmail(userId: UUID): String? = null

        override suspend fun cancel(externalRef: String) {
            cancelCalls += externalRef
            if (externalRef in failRefs) throw RuntimeException("provider down")
        }

        override suspend fun reactivate(
            userId: UUID,
            currentExternalRef: String,
            tier: Tier,
            startDate: Instant,
        ): ProviderSubscriptionState = error("unused")

        override suspend fun listActiveSubscriptions(): List<ProviderSubscriptionRef> = emptyList()
    }

    private class InMemorySubscriptions : SubscriptionRepository {
        private val byUser = ConcurrentHashMap<UUID, Subscription>()

        override suspend fun findByUserId(userId: UUID): Subscription? = byUser[userId]

        override suspend fun findByExternalRef(externalRef: String): Subscription? =
            byUser.values.firstOrNull { it.externalRef == externalRef }

        override suspend fun save(subscription: Subscription) {
            byUser[subscription.userId] = subscription
        }

        override suspend fun lastChangedAt(userId: UUID): Instant? = error("unused")

        override suspend fun compareAndSetFromPendingCancellation(next: Subscription): Boolean {
            val current = byUser[next.userId] ?: return false
            if (current.status != SubscriptionStatus.PENDING_CANCELLATION) return false
            byUser[next.userId] = next
            return true
        }

        override suspend fun fillMissingPeriodEnd(dated: Subscription): Boolean = error("unused")

        override suspend fun delete(userId: UUID) {
            byUser.remove(userId)
        }

        override suspend fun listActive(): List<Subscription> = byUser.values.toList()

        override suspend fun listPendingCancellationExpiredAt(now: Instant): List<Subscription> =
            byUser.values.filter {
                it.status == SubscriptionStatus.PENDING_CANCELLATION && it.periodEnd?.isAfter(now) == false
            }
    }

    private class RecordingPublisher : SubscriptionPublisher {
        val events = CopyOnWriteArrayList<SubscriptionChanged>()

        override suspend fun publish(event: SubscriptionChanged) {
            events += event
        }
    }

    private companion object {
        val FIXED_NOW: Instant = Instant.parse("2026-06-29T12:00:00Z")
    }
}
