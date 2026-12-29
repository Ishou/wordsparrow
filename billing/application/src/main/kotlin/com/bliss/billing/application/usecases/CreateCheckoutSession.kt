package com.bliss.billing.application.usecases

import com.bliss.billing.application.ports.BillingProviderPort
import com.bliss.billing.application.ports.CheckoutUrls
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.ConsentRepository
import com.bliss.billing.application.ports.SubscriptionRepository
import com.bliss.billing.domain.Cadence
import com.bliss.billing.domain.CheckoutConsent
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException

sealed interface CreateCheckoutSessionOutcome {
    data class Success(
        val urls: CheckoutUrls,
    ) : CreateCheckoutSessionOutcome

    data object AlreadySubscribed : CreateCheckoutSessionOutcome
}

class CreateCheckoutSession(
    private val provider: BillingProviderPort,
    private val repository: SubscriptionRepository,
    private val consentRepository: ConsentRepository,
    private val clock: Clock,
) {
    suspend fun execute(
        userId: UUID,
        tier: Tier,
        cadence: Cadence,
        email: String?,
        consent: CheckoutConsent?,
    ): CreateCheckoutSessionOutcome {
        // A scheduled non-renewal past its paid period no longer blocks a fresh subscribe, else the user is stranded once access lapses.
        if (repository.findByUserId(userId)?.withKnownPeriodEnd()?.blocksNewSubscription(clock.now()) == true) {
            return CreateCheckoutSessionOutcome.AlreadySubscribed
        }
        if (consent != null) {
            consentRepository.record(userId, consent, email, clock.now())
        }
        return CreateCheckoutSessionOutcome.Success(atProvider { createCheckout(userId, tier, cadence, email) })
    }

    // Without a date a still-running period would be sold twice; storing it also makes the subscription resumable.
    private suspend fun Subscription.withKnownPeriodEnd(): Subscription {
        if (status != SubscriptionStatus.PENDING_CANCELLATION || periodEnd != null) return this
        val known = atProvider { fetchByReference(externalRef) }?.periodEnd ?: return this
        return copy(periodEnd = known).also { repository.compareAndSetFromPendingCancellation(it) }
    }

    private suspend fun <T> atProvider(call: suspend BillingProviderPort.() -> T): T =
        try {
            provider.call()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            throw ProviderUnavailable(e)
        }
}
