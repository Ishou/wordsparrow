package com.bliss.survey.infrastructure.nats

import assertk.assertThat
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEqualTo
import com.bliss.survey.application.ports.ActionLogRepository
import com.bliss.survey.application.ports.MaintainerRole
import com.bliss.survey.application.ports.MaintainerRoleRepository
import com.bliss.survey.application.ports.PairRatingRepository
import com.bliss.survey.application.ports.ProposedByRepository
import com.bliss.survey.application.ports.RatingRepository
import com.bliss.survey.application.ports.SignalementRepository
import com.bliss.survey.application.ports.SurveyItemRepository
import com.bliss.survey.application.ports.UserProgressRepository
import com.bliss.survey.application.usecases.AnonymizeUserRatingsUseCase
import com.bliss.survey.domain.model.ActionId
import com.bliss.survey.domain.model.ItemId
import com.bliss.survey.domain.model.PairRating
import com.bliss.survey.domain.model.PairRatingId
import com.bliss.survey.domain.model.PlayerReport
import com.bliss.survey.domain.model.Rating
import com.bliss.survey.domain.model.ReportId
import com.bliss.survey.domain.model.ReportStatus
import com.bliss.survey.domain.model.SurveyAction
import com.bliss.survey.domain.model.SurveyItem
import com.bliss.survey.domain.model.Tier
import com.bliss.survey.domain.model.UserId
import com.bliss.survey.domain.routing.KCoveragePolicy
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
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicInteger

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
        createStream()
    }

    // The publisher, identity-api, owns this stream in production.
    private fun createStream() {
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
    fun `consumer triggers anonymise exactly once per delivered event`() =
        runBlocking {
            nats.jetStreamManagement().purgeStream(UserDeletedConsumer.STREAM_NAME)

            val anonymisedUsers = ConcurrentLinkedQueue<UserId>()
            val invocations = AtomicInteger()
            val anonymise =
                AnonymizeUserRatingsUseCase(
                    ratings = CapturingRatings(invocations, anonymisedUsers),
                    pairRatings = NoopPairRatings,
                    proposedBy = NoopProposedBy,
                    items = NoopItems,
                    progress = NoopProgress,
                    maintainerRoles = NoopMaintainerRoles,
                    actions = NoopActionLog,
                    signalements = NoopSignalements,
                )
            val consumer =
                UserDeletedConsumer(
                    nats = nats,
                    anonymise = anonymise,
                    scope = scope,
                    pollWait = Duration.ofMillis(200),
                )
            consumer.start()

            val userId = UUID.fromString("00000000-0000-7000-8000-000000000010")
            val payload =
                """{"userId":"$userId","deletedAt":"${Instant.parse("2026-05-25T12:00:00Z")}"}"""
            nats.jetStream().publish(UserDeletedConsumer.SUBJECT, payload.toByteArray())

            // Poll up to 5 s for the use case to be invoked once.
            val deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos()
            while (invocations.get() < 1 && System.nanoTime() < deadline) {
                delay(50)
            }
            // No duplicate redelivery within an additional 1 s window.
            delay(1000)
            consumer.stop()

            assertThat(anonymisedUsers.toList()).containsExactlyInAnyOrder(UserId(userId))
            check(invocations.get() == 1) { "expected exactly one invocation, got ${invocations.get()}" }
        }

    @Test
    fun `ensure is idempotent across repeated invocations`() {
        // addOrUpdateConsumer with a matching config must be a no-op.
        UserDeletedConsumerConfig.ensure(nats)
        UserDeletedConsumerConfig.ensure(nats)
        UserDeletedConsumerConfig.ensure(nats)
    }

    @Test
    fun `ensure throws when an active subscriber pins a different deliverSubject`() {
        // NATS 2.10 only treats deliverSubject as immutable while a push subscriber is bound.
        val legacySubject = "_INBOX.legacy.random.${UUID.randomUUID()}"
        val incompatible =
            io.nats.client.api.ConsumerConfiguration
                .builder()
                .durable(UserDeletedConsumerConfig.DURABLE_NAME)
                .filterSubject(UserDeletedConsumerConfig.SUBJECT)
                .ackPolicy(io.nats.client.api.AckPolicy.Explicit)
                .deliverSubject(legacySubject)
                .build()
        nats.jetStreamManagement().addOrUpdateConsumer(UserDeletedConsumerConfig.STREAM_NAME, incompatible)

        // Active bound subscription pins deliverSubject as immutable — this is the trigger.
        val activeSub =
            nats.jetStream().subscribe(
                UserDeletedConsumerConfig.SUBJECT,
                io.nats.client.PushSubscribeOptions
                    .builder()
                    .bind(true)
                    .stream(UserDeletedConsumerConfig.STREAM_NAME)
                    .durable(UserDeletedConsumerConfig.DURABLE_NAME)
                    .build(),
            )
        try {
            var thrown: io.nats.client.JetStreamApiException? = null
            try {
                UserDeletedConsumerConfig.ensure(nats)
            } catch (e: io.nats.client.JetStreamApiException) {
                thrown = e
            }
            check(thrown != null) { "expected JetStreamApiException, none thrown" }
            check(thrown.apiErrorCode == 10013) {
                "expected error code 10013, got ${thrown.apiErrorCode}"
            }
        } finally {
            activeSub.unsubscribe()
        }

        // After explicit deletion, the next call must succeed.
        UserDeletedConsumerConfig.deleteConsumer(nats)
        UserDeletedConsumerConfig.ensure(nats)
        val info =
            nats.jetStreamManagement().getConsumerInfo(
                UserDeletedConsumerConfig.STREAM_NAME,
                UserDeletedConsumerConfig.DURABLE_NAME,
            )
        check(info.consumerConfiguration.deliverSubject == UserDeletedConsumerConfig.DELIVER_SUBJECT) {
            "expected deliverSubject=${UserDeletedConsumerConfig.DELIVER_SUBJECT}, got ${info.consumerConfiguration.deliverSubject}"
        }
    }

    @Test
    fun `when the listening pod stops the other one takes over`() =
        runBlocking {
            val durable = uniqueDurable()
            val handled = List(2) { ConcurrentLinkedQueue<UserId>() }
            val (leaving, arriving) = handled.map { consumerFor(CapturingRatings(AtomicInteger(), it), durable) }
            leaving.start()
            awaitUntil { isBound(durable) }
            arriving.start()
            delay(1000)
            val during = publishDeleted()
            awaitUntil { during in handled[0] }

            leaving.stop()
            val after = publishDeleted()
            awaitUntil { after in handled[1] }
            arriving.stop()

            assertThat(handled.map { users -> listOf(during, after).filter { it in users } })
                .isEqualTo(listOf(listOf(during), listOf(after)))
        }

    @Test
    fun `an event sent before the pod listens is handled once it does`() =
        runBlocking {
            val handled = ConcurrentLinkedQueue<UserId>()
            val user = publishDeleted()

            val consumer = consumerFor(CapturingRatings(AtomicInteger(), handled), uniqueDurable())
            consumer.start()
            awaitUntil { user in handled }
            consumer.stop()

            assertThat(user in handled).isEqualTo(true)
        }

    @Test
    fun `a stream that comes after the pod is picked up`() =
        runBlocking {
            nats.jetStreamManagement().deleteStream(UserDeletedConsumer.STREAM_NAME)
            val handled = ConcurrentLinkedQueue<UserId>()
            val consumer = consumerFor(CapturingRatings(AtomicInteger(), handled), uniqueDurable())
            consumer.start()
            delay(1000)

            createStream()
            val user = publishDeleted()
            awaitUntil { user in handled }
            consumer.stop()

            assertThat(handled.toList()).isEqualTo(listOf(user))
        }

    @Test
    fun `the durable a Job created is taken over with the events it holds`() =
        runBlocking {
            val durable = uniqueDurable()
            val fromJob = ConsumerConfiguration.builder(configuration(durable)).maxDeliver(5).build()
            nats.jetStreamManagement().purgeStream(UserDeletedConsumer.STREAM_NAME)
            nats.jetStreamManagement().addOrUpdateConsumer(UserDeletedConsumer.STREAM_NAME, fromJob)
            val created = consumerInfo(durable).creationTime
            val user = publishDeleted()

            val handled = ConcurrentLinkedQueue<UserId>()
            val consumer = consumerFor(CapturingRatings(AtomicInteger(), handled), durable)
            consumer.start()
            awaitUntil { user in handled }
            consumer.stop()

            assertThat(handled.toList()).isEqualTo(listOf(user))
            assertThat(consumerInfo(durable).creationTime).isEqualTo(created)
            assertThat(consumerInfo(durable).consumerConfiguration.maxDeliver).isEqualTo(UserDeletedConsumerConfig.MAX_DELIVER)
        }

    @Test
    fun `an event that fails is delivered again`() =
        runBlocking {
            val handled = ConcurrentLinkedQueue<UserId>()
            val consumer = consumerFor(CapturingRatings(AtomicInteger(), handled, failures = AtomicInteger(2)), uniqueDurable())
            nats.jetStreamManagement().purgeStream(UserDeletedConsumer.STREAM_NAME)
            consumer.start()

            val user = publishDeleted()
            awaitUntil { handled.size >= 3 }
            delay(1000)
            consumer.stop()

            assertThat(handled.toList()).isEqualTo(List(3) { user })
        }

    @Test
    fun `an event that never succeeds ends in the stream the alert watches`() =
        runBlocking {
            nats.jetStreamManagement().addStream(
                StreamConfiguration
                    .builder()
                    .name(DLQ_STREAM)
                    .subjects("${MaxDeliveriesDlqRepublisher.DEFAULT_DLQ_SUBJECT_PREFIX}>")
                    .storageType(StorageType.Memory)
                    .build(),
            )
            nats.jetStreamManagement().purgeStream(UserDeletedConsumer.STREAM_NAME)
            val durable = uniqueDurable()
            val republisher =
                MaxDeliveriesDlqRepublisher(nats, nats.jetStreamManagement(), UserDeletedConsumer.STREAM_NAME, listOf(durable))
            republisher.start()
            val consumer = consumerFor(CapturingRatings(AtomicInteger(), ConcurrentLinkedQueue(), AtomicInteger(Int.MAX_VALUE)), durable)
            consumer.start()

            val user = publishDeleted()
            awaitUntil {
                nats
                    .jetStreamManagement()
                    .getStreamInfo(DLQ_STREAM)
                    .streamState.msgCount > 0
            }
            consumer.stop()
            republisher.close()

            val letter = nats.jetStreamManagement().getMessage(DLQ_STREAM, 1)
            assertThat(deletedAccount(letter.data!!)).isEqualTo(user)
            assertThat(letter.headers!!.getFirst(MaxDeliveriesDlqRepublisher.HEADER_CONSUMER)).isEqualTo(durable)
        }

    @Test
    fun `a durable deleted under the listener is re-created`() =
        runBlocking {
            val durable = uniqueDurable()
            val handled = ConcurrentLinkedQueue<UserId>()
            val consumer = consumerFor(CapturingRatings(AtomicInteger(), handled), durable)
            consumer.start()
            awaitUntil { isBound(durable) }
            nats.jetStreamManagement().deleteConsumer(UserDeletedConsumer.STREAM_NAME, durable)

            val user = publishDeleted()
            awaitUntil { user in handled }
            consumer.stop()

            assertThat(user in handled).isEqualTo(true)
        }

    private fun consumerFor(
        ratings: RatingRepository,
        durable: String,
    ) = UserDeletedConsumer(
        nats = nats,
        anonymise =
            AnonymizeUserRatingsUseCase(
                ratings = ratings,
                pairRatings = NoopPairRatings,
                proposedBy = NoopProposedBy,
                items = NoopItems,
                progress = NoopProgress,
                maintainerRoles = NoopMaintainerRoles,
                actions = NoopActionLog,
                signalements = NoopSignalements,
            ),
        scope = scope,
        configuration = configuration(durable),
        retryDelay = { Duration.ofMillis(50) },
        bindInterval = Duration.ofMillis(300),
        pollWait = Duration.ofMillis(200),
    )

    private fun configuration(durable: String): ConsumerConfiguration =
        ConsumerConfiguration
            .builder(UserDeletedConsumerConfig.consumerConfiguration())
            .durable(durable)
            .deliverSubject("_DELIVER.$durable")
            .build()

    private fun uniqueDurable() = "survey-api-test-${UUID.randomUUID().toString().take(8)}"

    private fun consumerInfo(durable: String) = nats.jetStreamManagement().getConsumerInfo(UserDeletedConsumer.STREAM_NAME, durable)

    private fun isBound(durable: String) = runCatching { consumerInfo(durable).isPushBound }.getOrDefault(false)

    private fun publishDeleted(): UserId {
        val user = UUID.randomUUID()
        val payload = """{"userId":"$user","deletedAt":"2026-05-25T12:00:00Z"}"""
        nats.jetStream().publish(UserDeletedConsumer.SUBJECT, payload.toByteArray())
        return UserId(user)
    }

    private suspend fun awaitUntil(predicate: () -> Boolean) {
        val deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos()
        while (!predicate() && System.nanoTime() < deadline) delay(50)
    }

    private class CapturingRatings(
        private val invocations: AtomicInteger,
        private val captured: ConcurrentLinkedQueue<UserId>,
        private val failures: AtomicInteger = AtomicInteger(),
    ) : RatingRepository {
        override suspend fun findAuthRating(
            itemId: ItemId,
            userId: UserId,
        ): Rating? = null

        override suspend fun insert(rating: Rating) = Unit

        override suspend fun deleteByIds(ids: List<com.bliss.survey.domain.model.RatingId>) = Unit

        override suspend fun countByItem(itemId: ItemId): Int = 0

        override suspend fun anonymiseForUser(userId: UserId) {
            invocations.incrementAndGet()
            captured += userId
            check(failures.getAndDecrement() <= 0) { "database down" }
        }

        override suspend fun aggregateForExport(
            since: Instant?,
            settledBefore: Instant,
        ) = emptyList<com.bliss.survey.application.ports.RatingAggregate>()

        override suspend fun priorMetaForMot(mot: String) =
            com.bliss.survey.application.ports
                .PriorLemmaMeta(emptyList(), emptyList())
    }

    private object NoopPairRatings : PairRatingRepository {
        override suspend fun insert(rating: PairRating): Boolean = true

        override suspend fun deleteById(id: PairRatingId) = Unit

        override suspend fun anonymiseForUser(userId: UserId) = Unit
    }

    private object NoopProposedBy : ProposedByRepository {
        override suspend fun insert(
            itemId: ItemId,
            userId: UserId,
            optedOut: Boolean,
        ) = Unit

        override suspend fun setOptOut(
            userId: UserId,
            optedOut: Boolean,
        ) = Unit

        override suspend fun listOptedOutByUser(userId: UserId): List<ItemId> = emptyList()

        override suspend fun delete(
            itemId: ItemId,
            userId: UserId,
        ) = Unit

        override suspend fun deleteByUser(userId: UserId) = Unit
    }

    private object NoopItems : SurveyItemRepository {
        override suspend fun findById(id: ItemId): SurveyItem? = null

        override suspend fun insert(item: SurveyItem) = Unit

        override suspend fun insertIfAbsent(item: SurveyItem): SurveyItem = item

        override suspend fun retire(
            id: ItemId,
            at: Instant,
        ) = Unit

        override suspend fun updatePos(
            id: ItemId,
            pos: com.bliss.survey.domain.model.Pos,
        ) = Unit

        override suspend fun pickUnratedForUser(
            userId: UserId,
            tier: Tier,
            exclude: Set<ItemId>,
        ): SurveyItem? = null

        override suspend fun pickPairForUser(
            userId: UserId,
            exclude: Set<ItemId>,
        ): com.bliss.survey.domain.model.ItemPair? = null

        override suspend fun countUnretiredByTier(): Map<Tier, Int> = emptyMap()

        override suspend fun listSaturated(policy: KCoveragePolicy): List<ItemId> = emptyList()

        override suspend fun listProposedByUser(userId: UserId) = emptyList<com.bliss.survey.application.ports.ProposedContribution>()

        override suspend fun deleteByIds(ids: Collection<ItemId>) = Unit

        override suspend fun deleteProposedWithRatings(ids: Collection<ItemId>) = Unit

        override suspend fun updateTrainingWeight(
            id: ItemId,
            weight: Double,
        ) = Unit
    }

    private object NoopProgress : UserProgressRepository {
        override suspend fun incrementItemsRated(
            userId: UserId,
            at: Instant,
        ) = Unit

        override suspend fun decrementItemsRated(
            userId: UserId,
            by: Int,
            priorLastRatedAt: Instant?,
        ) = Unit

        override suspend fun updateCalibrationAgreement(
            userId: UserId,
            agreement: Double,
        ) = Unit

        override suspend fun get(userId: UserId) = null

        override suspend fun deleteByUser(userId: UserId) = Unit
    }

    private object NoopActionLog : ActionLogRepository {
        override suspend fun insert(action: SurveyAction) = Unit

        override suspend fun findByTokenHash(tokenHash: ByteArray): SurveyAction? = null

        override suspend fun markUndone(
            id: ActionId,
            at: Instant,
        ) = false

        override suspend fun scrubUser(userId: UserId) = Unit
    }

    private object NoopMaintainerRoles : MaintainerRoleRepository {
        override suspend fun find(userId: UserId): MaintainerRole? = null

        override suspend fun upsert(role: MaintainerRole) = Unit

        override suspend fun delete(userId: UserId) = Unit

        override suspend fun listMaintainers(): List<UserId> = emptyList()
    }

    private object NoopSignalements : SignalementRepository {
        override suspend fun insert(report: PlayerReport) = true

        override suspend fun findExisting(
            reporterId: UserId,
            clueText: String,
            puzzleId: UUID?,
        ): ReportId? = null

        override suspend fun listPending(): List<PlayerReport> = emptyList()

        override suspend fun listHandled(limit: Int): List<PlayerReport> = emptyList()

        override suspend fun findById(id: ReportId): PlayerReport? = null

        override suspend fun updateStatus(
            id: ReportId,
            status: ReportStatus,
            triagedBy: UserId,
            triagedAt: Instant,
        ) = Unit

        override suspend fun revertToPending(id: ReportId) = Unit

        override suspend fun anonymiseForUser(userId: UserId) = Unit

        override suspend fun eraseHandledNotes(): Int = error("not used")

        override suspend fun deleteHandledUntil(cutoff: Instant): Int = error("not used")
    }

    private companion object {
        const val DLQ_STREAM = "WORDSPARROW_USER_EVENTS_DLQ"
    }
}
