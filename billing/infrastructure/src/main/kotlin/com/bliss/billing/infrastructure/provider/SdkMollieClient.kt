package com.bliss.billing.infrastructure.provider

import com.mollie.mollie.Client
import com.mollie.mollie.models.components.Amount
import com.mollie.mollie.models.components.EntityCustomer
import com.mollie.mollie.models.components.ListPaymentResponse
import com.mollie.mollie.models.components.ListSubscriptionResponse
import com.mollie.mollie.models.components.Locale
import com.mollie.mollie.models.components.Metadata
import com.mollie.mollie.models.components.PaymentRequest
import com.mollie.mollie.models.components.PaymentResponse
import com.mollie.mollie.models.components.Security
import com.mollie.mollie.models.components.SequenceType
import com.mollie.mollie.models.components.Sorting
import com.mollie.mollie.models.components.SubscriptionRequest
import com.mollie.mollie.models.components.SubscriptionResponse
import com.mollie.mollie.models.errors.ClientError
import com.mollie.mollie.models.operations.GetPaymentRequest
import com.mollie.mollie.models.operations.ListAllSubscriptionsRequest
import com.mollie.mollie.models.operations.ListCustomerPaymentsRequest
import com.mollie.mollie.models.operations.ListMandatesRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.openapitools.jackson.nullable.JsonNullable
import java.net.URI
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset

/** Sole Mollie SDK import (ADR-0078): blocking calls run on IO dispatcher, responses flattened to [MollieClient] primitives. */
class SdkMollieClient(
    private val sdk: Client,
) : MollieClient {
    constructor(config: MollieConfig) : this(
        Client
            .builder()
            .security(Security.builder().apiKey(config.apiKey).build())
            .build(),
    )

    override suspend fun createCustomer(
        userReference: String,
        email: String?,
    ): String =
        withContext(Dispatchers.IO) {
            val customer =
                EntityCustomer
                    .builder()
                    .metadata(metadataOf(userReference))
                    .apply { email?.let { email(it) } }
                    .build()
            val response =
                sdk
                    .customers()
                    .create()
                    .entityCustomer(customer)
                    .call()
            response.customerResponse().orElseThrow { IllegalStateException("Mollie returned no customer body") }.id()
        }

    override suspend fun createFirstPayment(
        customerId: String,
        amountValue: String,
        currency: String,
        description: String,
        redirectUrl: String,
        cancelUrl: String,
        webhookUrl: String,
        metadata: Map<String, String>,
    ): MolliePayment =
        withContext(Dispatchers.IO) {
            val request =
                PaymentRequest
                    .builder()
                    .description(description)
                    .amount(
                        Amount
                            .builder()
                            .currency(currency)
                            .value(amountValue)
                            .build(),
                    ).redirectUrl(redirectUrl)
                    .cancelUrl(cancelUrl)
                    .webhookUrl(webhookUrl)
                    .sequenceType(SequenceType.FIRST)
                    .customerId(customerId)
                    // fr_FR localises the hosted checkout (where Mollie collects the shopper email) and the confirmation Mollie mails them (ADR-0078: we hold no email).
                    .locale(Locale.FRFR)
                    .metadata(metadataOf(metadata))
                    .build()
            val response =
                sdk
                    .payments()
                    .create()
                    .paymentRequest(request)
                    .call()
            response.paymentResponse().orElseThrow { IllegalStateException("Mollie returned no payment body") }.toDto()
        }

    override suspend fun getPayment(paymentId: String): MolliePayment? =
        withContext(Dispatchers.IO) {
            notFoundToNull {
                sdk
                    .payments()
                    .get()
                    .request(GetPaymentRequest.builder().paymentId(paymentId).build())
                    .call()
                    .paymentResponse()
                    .map { it.toDto() }
                    .orElse(null)
            }
        }

    override suspend fun getCustomerEmail(customerId: String): String? =
        withContext(Dispatchers.IO) {
            notFoundToNull {
                sdk
                    .customers()
                    .get()
                    .customerId(customerId)
                    .call()
                    .customerResponse()
                    .flatMap { it.email() }
                    .orElse(null)
            }
        }

    override suspend fun listCustomerPayments(
        customerId: String,
        from: String?,
        limit: Int,
    ): MolliePaymentPage =
        withContext(Dispatchers.IO) {
            val request =
                ListCustomerPaymentsRequest
                    .builder()
                    .customerId(customerId)
                    // Mollie defaults to newest-first; DESC is explicit so the receipts contract holds if that default ever changes.
                    .sort(Sorting.DESC)
                    .limit(limit.toLong())
                    .apply { if (from != null) from(from) }
                    .build()
            val body =
                sdk
                    .customers()
                    .listPayments()
                    .request(request)
                    .call()
                    .`object`()
                    .orElse(null)
                    ?: return@withContext MolliePaymentPage(emptyList(), null, incomplete = true)
            val payments =
                body
                    .embedded()
                    .payments()
                    .orElse(emptyList())
                    .map { it.toRecord() }
            val ownList =
                body.count() == 0L &&
                    body
                        .links()
                        .self()
                        .href()
                        .contains("/customers/$customerId/payments")
            val next = body.links().next()
            val cursor = nextCursorFrom(next.flatMap { it.href() }.orElse(null))
            MolliePaymentPage(payments, cursor, incomplete = (next.isPresent && cursor == null) || (payments.isEmpty() && !ownList))
        }

    override suspend fun createSubscription(
        customerId: String,
        mandateId: String,
        amountValue: String,
        currency: String,
        interval: String,
        startDate: LocalDate?,
        description: String,
        webhookUrl: String,
        metadata: Map<String, String>,
        idempotencyKey: String?,
    ): MollieSubscription =
        withContext(Dispatchers.IO) {
            val request =
                SubscriptionRequest
                    .builder()
                    .amount(
                        Amount
                            .builder()
                            .currency(currency)
                            .value(amountValue)
                            .build(),
                    ).interval(interval)
                    .apply { startDate?.let { startDate(it.toString()) } }
                    .description(description)
                    .mandateId(mandateId)
                    .webhookUrl(webhookUrl)
                    .metadata(metadataOf(metadata))
                    .build()
            sdk
                .subscriptions()
                .create()
                .customerId(customerId)
                .apply { idempotencyKey?.let { idempotencyKey(it) } }
                .subscriptionRequest(request)
                .call()
                .subscriptionResponse()
                .orElseThrow { IllegalStateException("Mollie returned no subscription body") }
                .toDto()
        }

    override suspend fun getSubscription(
        customerId: String,
        subscriptionId: String,
    ): MollieSubscription? =
        withContext(Dispatchers.IO) {
            notFoundToNull {
                sdk
                    .subscriptions()
                    .get()
                    .customerId(customerId)
                    .subscriptionId(subscriptionId)
                    .call()
                    .subscriptionResponse()
                    .map { it.toDto() }
                    .orElse(null)
            }
        }

    override suspend fun listMandates(customerId: String): List<MollieMandate> =
        withContext(Dispatchers.IO) {
            sdk
                .mandates()
                .list()
                .request(ListMandatesRequest.builder().customerId(customerId).build())
                .callAsIterable()
                .asSequence()
                .flatMap { page ->
                    page
                        .`object`()
                        .map { it.embedded().mandates() }
                        .orElse(emptyList())
                        .asSequence()
                }.map {
                    MollieMandate(
                        id = it.id(),
                        status = it.status().value(),
                        // Mollie createdAt carries an explicit offset (e.g. +00:00); tolerate a malformed value so mandate selection never throws on a parse.
                        createdAt = runCatching { OffsetDateTime.parse(it.createdAt()).toInstant() }.getOrNull(),
                    )
                }.toList()
        }

    override suspend fun listAllSubscriptions(): List<MollieSubscription> =
        withContext(Dispatchers.IO) {
            sdk
                .subscriptions()
                .all()
                .request(ListAllSubscriptionsRequest.builder().limit(MAX_PAGE_SIZE).build())
                .callAsIterable()
                .asSequence()
                .flatMap { page ->
                    page
                        .`object`()
                        .map { it.embedded().subscriptions().orElse(emptyList()) }
                        .orElse(emptyList())
                        .asSequence()
                }.map { it.toDto() }
                .toList()
        }

    override suspend fun cancelSubscription(
        customerId: String,
        subscriptionId: String,
    ) {
        withContext(Dispatchers.IO) {
            try {
                sdk
                    .subscriptions()
                    .cancel()
                    .customerId(customerId)
                    .subscriptionId(subscriptionId)
                    .call()
            } catch (e: ClientError) {
                // Mollie surfaces a gone resource as ErrorResponse or APIException depending on content-type; both extend ClientError.
                if (e.code() in GONE_CODES) throw MollieResourceGoneException("subscription $subscriptionId is gone (${e.code()})")
                throw e
            }
        }
    }

    private fun PaymentResponse.toDto(): MolliePayment =
        MolliePayment(
            id = id(),
            status = status().value(),
            checkoutUrl = links().checkout().map { it.href() }.orElse(null),
            customerId = customerId().orElse(null),
            subscriptionId = subscriptionId().toNullable(),
            metadata = metadata().toNullable()?.toStringMap() ?: emptyMap(),
            mandateId = mandateId().toNullable(),
        )

    private fun SubscriptionResponse.toDto(): MollieSubscription =
        MollieSubscription(
            id = id(),
            customerId = customerId(),
            status = status().value(),
            nextPaymentDate =
                nextPaymentDate().toNullable()?.let {
                    LocalDate.parse(it).atStartOfDay(ZoneOffset.UTC).toInstant()
                },
            metadata = metadata().orElse(null)?.toStringMap() ?: emptyMap(),
            startDate = LocalDate.parse(startDate()),
            canceledAt = canceledAt().toNullable()?.let { OffsetDateTime.parse(it).toInstant() },
        )

    private fun ListSubscriptionResponse.toDto(): MollieSubscription =
        MollieSubscription(
            id = id(),
            customerId = customerId(),
            status = status().value(),
            nextPaymentDate =
                nextPaymentDate().toNullable()?.let {
                    LocalDate.parse(it).atStartOfDay(ZoneOffset.UTC).toInstant()
                },
            metadata = metadata().orElse(null)?.toStringMap() ?: emptyMap(),
            startDate = LocalDate.parse(startDate()),
            canceledAt = canceledAt().toNullable()?.let { OffsetDateTime.parse(it).toInstant() },
            createdAt = OffsetDateTime.parse(createdAt()).toInstant(),
        )

    private fun ListPaymentResponse.toRecord(): MolliePaymentRecord =
        MolliePaymentRecord(
            amountValue = amount().value(),
            currency = amount().currency(),
            status = status().value(),
            // Mollie timestamps carry an explicit offset (e.g. +00:00); OffsetDateTime parses them where Instant.parse would reject.
            paidAt = paidAt().toNullable()?.let { OffsetDateTime.parse(it).toInstant() },
            createdAt = OffsetDateTime.parse(createdAt()).toInstant(),
        )

    // Mollie's next link is a full URL; the opaque cursor is its `from` query param (a payment id).
    private fun nextCursorFrom(nextHref: String?): String? =
        nextHref
            ?.let { URI(it).query }
            ?.split("&")
            ?.firstOrNull { it.startsWith("from=") }
            ?.substringAfter("from=")
            ?.takeIf { it.isNotBlank() }

    private fun <T> notFoundToNull(block: () -> T?): T? =
        try {
            block()
        } catch (e: ClientError) {
            // Mollie surfaces a 404 as ErrorResponse or APIException depending on content-type; both extend ClientError.
            if (e.code() == NOT_FOUND) null else throw e
        }

    private fun Metadata.toStringMap(): Map<String, String> =
        (value() as? Map<*, *>)
            ?.entries
            ?.mapNotNull { (k, v) -> if (k != null && v != null) k.toString() to v.toString() else null }
            ?.toMap()
            ?: emptyMap()

    private fun <T> JsonNullable<T>.toNullable(): T? = if (isPresent) get() else null

    private fun metadataOf(value: String): Metadata = Metadata.of(value)

    private fun metadataOf(value: Map<String, String>): Metadata = Metadata.of(HashMap<String, Any>(value))

    private companion object {
        const val NOT_FOUND = 404
        const val MAX_PAGE_SIZE = 250L
        val GONE_CODES = setOf(404, 410, 422)
    }
}
