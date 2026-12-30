package com.bliss.billing.infrastructure.provider

import com.bliss.billing.application.ports.BillingProviderPort
import com.bliss.billing.application.ports.CheckoutUrls
import com.bliss.billing.application.ports.NoValidMandateException
import com.bliss.billing.application.ports.ProviderSubscriptionRef
import com.bliss.billing.application.ports.ProviderSubscriptionState
import com.bliss.billing.application.ports.ReactivationCadenceUnresolvableException
import com.bliss.billing.domain.BillingSource
import com.bliss.billing.domain.Cadence
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/** Mollie [BillingProviderPort] implementation (ADR-0078): hosted SAQ-A checkout, re-fetch-by-id webhook auth. */
class MollieBillingAdapter(
    private val client: MollieClient,
    private val customerStore: MollieCustomerStore,
    private val config: MollieConfig,
    private val clock: Clock = Clock.systemUTC(),
) : BillingProviderPort {
    private val log = LoggerFactory.getLogger(MollieBillingAdapter::class.java)

    override suspend fun createCheckout(
        userId: UUID,
        tier: Tier,
        cadence: Cadence,
        email: String?,
    ): CheckoutUrls {
        val customerId = customerStore.findOrCreate(userId) { client.createCustomer(userId.toString(), email) }
        val payment =
            client.createFirstPayment(
                customerId = customerId,
                // The first payment already covers period one, so it is charged at the cadence's real price (the recurring subscription then starts one interval later).
                amountValue = config.subscriptionAmountFor(cadence),
                currency = config.currency,
                description = config.descriptionFor(cadence),
                redirectUrl = config.successUrl,
                cancelUrl = config.cancelUrl,
                webhookUrl = config.webhookUrl,
                // Cadence rides in metadata so the recurring subscription (created later, webhook-side) derives its price/interval server-side.
                metadata = metadataOf(userId, tier, cadence),
            )
        val checkoutUrl =
            requireNotNull(payment.checkoutUrl) { "Mollie payment ${payment.id} returned no checkout URL" }
        return CheckoutUrls(checkoutUrl = checkoutUrl, successUrl = config.successUrl, cancelUrl = config.cancelUrl)
    }

    override suspend fun createSubscription(
        userId: UUID,
        firstPaymentRef: String,
        tier: Tier,
        paidUntil: Instant?,
    ): ProviderSubscriptionState {
        val ref = MollieReference.decode(firstPaymentRef)
        require(ref is MollieReference.Payment) { "createSubscription expects a first-payment reference: $firstPaymentRef" }
        val payment = requireNotNull(client.getPayment(ref.paymentId)) { "first payment $firstPaymentRef not found" }
        val customerId = requireNotNull(payment.customerId) { "first payment ${payment.id} has no customer" }
        val mandateId = requireNotNull(payment.mandateId) { "first payment ${payment.id} established no mandate" }
        // The reference goes with an order never paid (ADR-0082); receipts and legal emails need it again.
        customerStore.findOrCreate(userId) { customerId }
        // The cadence chosen at checkout was stored in the first-payment metadata; it drives the recurring price/interval.
        val cadence = cadenceFrom(payment.metadata)
        val subscription =
            client.createSubscription(
                customerId = customerId,
                mandateId = mandateId,
                amountValue = config.subscriptionAmountFor(cadence),
                currency = config.currency,
                interval = config.subscriptionIntervalFor(cadence),
                // Defer the first recurring charge by one interval: the paid first payment already covers period one, so charging today would double-bill.
                startDate = firstDayCovered(paidUntil).plus(config.startOffsetFor(cadence)),
                description = config.descriptionFor(cadence),
                webhookUrl = config.webhookUrl,
                metadata = metadataOf(userId, tier, cadence),
                // Overlapping deliveries and retries of one payment must get the same subscription back.
                idempotencyKey = payment.id,
            )
        val status =
            checkNotNull(MollieStatusMapping.fromSubscriptionStatus(subscription.status)) {
                "created subscription ${subscription.id} has non-actionable status ${subscription.status}"
            }
        return ProviderSubscriptionState(
            externalRef = MollieReference.subscription(subscription.customerId, subscription.id),
            userId = userId,
            tier = tier,
            status = status,
            source = BillingSource.MOLLIE,
            periodEnd = subscription.nextPaymentDate,
            cadence = cadence,
        )
    }

    private fun firstDayCovered(paidUntil: Instant?): LocalDate =
        listOfNotNull(LocalDate.now(clock), paidUntil?.atOffset(ZoneOffset.UTC)?.toLocalDate()).max()

    override suspend fun fetchCustomerEmail(userId: UUID): String? =
        customerStore.findCustomerId(userId)?.let { client.getCustomerEmail(it) }

    override suspend fun fetchByReference(externalRef: String): ProviderSubscriptionState? =
        when (val ref = MollieReference.decode(externalRef)) {
            is MollieReference.Subscription ->
                client.getSubscription(ref.customerId, ref.subscriptionId)?.toState()
            is MollieReference.Payment ->
                client.getPayment(ref.paymentId)?.toState()
        }

    override suspend fun cancel(externalRef: String) {
        val ref = MollieReference.decode(externalRef)
        if (ref !is MollieReference.Subscription) return
        try {
            client.cancelSubscription(ref.customerId, ref.subscriptionId)
        } catch (e: MollieResourceGoneException) {
            log.info("mollie_cancel_noop external_ref={} reason={}", externalRef, e.message)
        }
    }

    override suspend fun reactivate(
        userId: UUID,
        currentExternalRef: String,
        tier: Tier,
        startDate: Instant,
    ): ProviderSubscriptionState {
        val customerId = resolveCustomerId(userId, currentExternalRef)
        val mandateId =
            client
                .listMandates(customerId)
                .filter { it.status == VALID_MANDATE }
                // Mollie lists mandates oldest-first; pick the most recent so a refreshed card binds, not the stale original (nulls sort last).
                .maxWithOrNull(compareBy(nullsFirst()) { it.createdAt })
                ?.id
                ?: throw NoValidMandateException("customer $customerId has no valid mandate to reactivate")
        val cadence = cadenceForReactivation(currentExternalRef)
        val subscription =
            client.createSubscription(
                customerId = customerId,
                mandateId = mandateId,
                amountValue = config.subscriptionAmountFor(cadence),
                currency = config.currency,
                interval = config.subscriptionIntervalFor(cadence),
                // Resume with the first recurring charge deferred to the current period end, so reactivation never charges now (CGV Art. 14.1).
                startDate = LocalDate.ofInstant(startDate, ZoneOffset.UTC),
                description = config.descriptionFor(cadence),
                webhookUrl = config.webhookUrl,
                metadata = metadataOf(userId, tier, cadence),
                // No key: the loser of two concurrent reactivations cancels its own subscription, which a shared key would make the winner's.
                idempotencyKey = null,
            )
        val status =
            checkNotNull(MollieStatusMapping.fromSubscriptionStatus(subscription.status)) {
                "reactivated subscription ${subscription.id} has non-actionable status ${subscription.status}"
            }
        return ProviderSubscriptionState(
            externalRef = MollieReference.subscription(subscription.customerId, subscription.id),
            userId = userId,
            tier = tier,
            status = status,
            source = BillingSource.MOLLIE,
            periodEnd = subscription.nextPaymentDate,
            cadence = cadence,
        )
    }

    private suspend fun resolveCustomerId(
        userId: UUID,
        currentExternalRef: String,
    ): String =
        (MollieReference.decode(currentExternalRef) as? MollieReference.Subscription)?.customerId
            ?: customerStore.findCustomerId(userId)
            ?: throw NoValidMandateException("no Mollie customer resolvable for user $userId")

    // The old (now-cancelled) subscription carries the cadence in its metadata; fail rather than guess, so a resume never silently downgrades annual→monthly (ADR-0080).
    private suspend fun cadenceForReactivation(currentExternalRef: String): Cadence {
        val ref =
            MollieReference.decode(currentExternalRef) as? MollieReference.Subscription
                ?: throw ReactivationCadenceUnresolvableException(
                    "cannot resolve cadence: $currentExternalRef is not a subscription reference",
                )
        val metadata =
            client.getSubscription(ref.customerId, ref.subscriptionId)?.metadata
                ?: throw ReactivationCadenceUnresolvableException("cannot resolve cadence: subscription ${ref.subscriptionId} not found")
        return metadata[CADENCE_KEY]?.let { runCatching { Cadence.fromWire(it) }.getOrNull() }
            ?: throw ReactivationCadenceUnresolvableException("cannot resolve cadence from subscription ${ref.subscriptionId} metadata")
    }

    override suspend fun listActiveSubscriptions(): List<ProviderSubscriptionRef> =
        client
            .listAllSubscriptions()
            .filter { MollieStatusMapping.fromSubscriptionStatus(it.status)?.isLive() == true }
            .map {
                ProviderSubscriptionRef(
                    externalRef = MollieReference.subscription(it.customerId, it.id),
                    userId = userIdFrom(it.metadata),
                    createdAt = it.createdAt,
                )
            }

    private fun userIdFrom(metadata: Map<String, String>): UUID? =
        metadata[USER_ID_KEY]?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    private suspend fun MolliePayment.toState(): ProviderSubscriptionState? {
        val mapped = MollieStatusMapping.fromPaymentStatus(status) ?: return null
        val identity = identityFrom(metadata) ?: return null
        val ref =
            if (subscriptionId != null && customerId != null) {
                MollieReference.subscription(customerId, subscriptionId)
            } else {
                id
            }
        return ProviderSubscriptionState(
            externalRef = ref,
            userId = identity.first,
            tier = identity.second,
            status = mapped,
            source = BillingSource.MOLLIE,
            periodEnd = if (mapped == SubscriptionStatus.ACTIVE) renewedPeriodEnd() else null,
            cadence = cadenceFrom(metadata),
        )
    }

    private suspend fun MolliePayment.renewedPeriodEnd(): Instant? {
        val subscription = client.getSubscription(customerId ?: return null, subscriptionId ?: return null) ?: return null
        val today = LocalDate.now(clock.withZone(MOLLIE_ZONE))
        val next = subscription.nextPaymentDate?.atOffset(ZoneOffset.UTC)?.toLocalDate()
        // Mollie does not document whether nextPaymentDate has already moved when a charge's webhook fires.
        val notMovedYet = next != null && !next.isAfter(today)
        return if (notMovedYet) subscription.chargeDateAfter(today) ?: subscription.nextPaymentDate else subscription.periodEnd()
    }

    // Mollie omits nextPaymentDate once cancelled; the paid period then ends on the first charge that no longer happens.
    private fun MollieSubscription.periodEnd(): Instant? =
        nextPaymentDate ?: canceledAt?.let { chargeDateAfter(it.atZone(MOLLIE_ZONE).toLocalDate()) }

    private fun MollieSubscription.chargeDateAfter(day: LocalDate): Instant? {
        val first = startDate ?: return null
        val interval = config.startOffsetFor(cadenceFrom(metadata))
        return generateSequence(0) { it + 1 }
            .map { first.plus(interval.multipliedBy(it)) }
            .first { it.isAfter(day) }
            .atStartOfDay(ZoneOffset.UTC)
            .toInstant()
    }

    private fun MollieSubscription.toState(): ProviderSubscriptionState? {
        val mapped = MollieStatusMapping.fromSubscriptionStatus(status) ?: return null
        val identity = identityFrom(metadata) ?: return null
        return ProviderSubscriptionState(
            externalRef = MollieReference.subscription(customerId, id),
            userId = identity.first,
            tier = identity.second,
            status = mapped,
            source = BillingSource.MOLLIE,
            periodEnd = periodEnd(),
            cadence = cadenceFrom(metadata),
        )
    }

    private fun metadataOf(
        userId: UUID,
        tier: Tier,
        cadence: Cadence,
    ): Map<String, String> = mapOf(USER_ID_KEY to userId.toString(), TIER_KEY to tier.value, CADENCE_KEY to cadence.wire)

    // Legacy first payments (pre-cadence) carry no cadence key; default to monthly so their subscription still creates.
    private fun cadenceFrom(metadata: Map<String, String>): Cadence =
        metadata[CADENCE_KEY]?.let { runCatching { Cadence.fromWire(it) }.getOrNull() } ?: Cadence.default

    private fun identityFrom(metadata: Map<String, String>): Pair<UUID, Tier>? {
        val rawUserId = metadata[USER_ID_KEY] ?: return null
        val rawTier = metadata[TIER_KEY] ?: return null
        val userId = runCatching { UUID.fromString(rawUserId) }.getOrNull() ?: return null
        val tier = runCatching { Tier.of(rawTier) }.getOrNull() ?: return null
        return userId to tier
    }

    private companion object {
        const val USER_ID_KEY = "userId"
        const val TIER_KEY = "tier"
        const val CADENCE_KEY = "cadence"
        const val VALID_MANDATE = "valid"
        val MOLLIE_ZONE: ZoneId = ZoneId.of("Europe/Amsterdam")
    }
}
