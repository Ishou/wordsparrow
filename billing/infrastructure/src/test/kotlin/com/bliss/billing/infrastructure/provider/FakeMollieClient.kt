package com.bliss.billing.infrastructure.provider

class FakeMollieClient : MollieClient {
    var nextCustomerId: String = "cust_created"
    var firstPayment: MolliePayment = MolliePayment("tr_first", "open", "https://checkout.test/1", "cust_created", null, emptyMap())

    val createdCustomers = mutableListOf<String>()
    val createdCustomerEmails = mutableListOf<String?>()
    val payments = mutableMapOf<String, MolliePayment>()
    val subscriptions = mutableMapOf<String, MollieSubscription>()
    val cancelCalls = mutableListOf<Pair<String, String>>()
    val goneSubscriptions = mutableSetOf<String>()

    var lastPaymentCustomerId: String? = null
    var lastPaymentMetadata: Map<String, String> = emptyMap()
    var lastPaymentAmount: String? = null
    var lastPaymentDescription: String? = null

    val createdSubscriptions = mutableListOf<MollieSubscription>()
    private val subscriptionsByKey = mutableMapOf<String?, MollieSubscription>()
    var allSubscriptions: List<MollieSubscription> = emptyList()
    var nextSubscription: MollieSubscription = MollieSubscription("sub_created", "cust_created", "active", null, emptyMap())
    var lastSubscriptionMandateId: String? = null
    var lastSubscriptionInterval: String? = null
    var lastSubscriptionAmount: String? = null
    var lastSubscriptionStartDate: java.time.LocalDate? = null
    var lastSubscriptionMetadata: Map<String, String> = emptyMap()

    override suspend fun createCustomer(
        userReference: String,
        email: String?,
    ): String {
        createdCustomers.add(userReference)
        createdCustomerEmails.add(email)
        return nextCustomerId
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
    ): MolliePayment {
        lastPaymentCustomerId = customerId
        lastPaymentMetadata = metadata
        lastPaymentAmount = amountValue
        lastPaymentDescription = description
        return firstPayment
    }

    override suspend fun getPayment(paymentId: String): MolliePayment? = payments[paymentId]

    val customerEmails = mutableMapOf<String, String?>()

    override suspend fun getCustomerEmail(customerId: String): String? = customerEmails[customerId]

    var customerPayments: MolliePaymentPage = MolliePaymentPage(emptyList(), null)
    var paymentPages: Map<String?, MolliePaymentPage> = emptyMap()
    var lastListCustomerId: String? = null
    var lastListFrom: String? = null
    var lastListLimit: Int? = null

    override suspend fun listCustomerPayments(
        customerId: String,
        from: String?,
        limit: Int,
    ): MolliePaymentPage {
        lastListCustomerId = customerId
        lastListFrom = from
        lastListLimit = limit
        return paymentPages[from] ?: customerPayments
    }

    override suspend fun createSubscription(
        customerId: String,
        mandateId: String,
        amountValue: String,
        currency: String,
        interval: String,
        startDate: java.time.LocalDate?,
        description: String,
        webhookUrl: String,
        metadata: Map<String, String>,
        idempotencyKey: String?,
    ): MollieSubscription {
        subscriptionsByKey[idempotencyKey]?.let { return it }
        lastSubscriptionMandateId = mandateId
        lastSubscriptionInterval = interval
        lastSubscriptionAmount = amountValue
        lastSubscriptionStartDate = startDate
        lastSubscriptionMetadata = metadata
        return nextSubscription.also {
            createdSubscriptions.add(it)
            if (idempotencyKey != null) subscriptionsByKey[idempotencyKey] = it
        }
    }

    override suspend fun getSubscription(
        customerId: String,
        subscriptionId: String,
    ): MollieSubscription? = subscriptions[subscriptionId]

    val mandatesByCustomer = mutableMapOf<String, List<MollieMandate>>()
    var lastListMandatesCustomerId: String? = null

    override suspend fun listMandates(customerId: String): List<MollieMandate> {
        lastListMandatesCustomerId = customerId
        return mandatesByCustomer[customerId] ?: emptyList()
    }

    override suspend fun listAllSubscriptions(): List<MollieSubscription> = allSubscriptions

    override suspend fun cancelSubscription(
        customerId: String,
        subscriptionId: String,
    ) {
        cancelCalls.add(customerId to subscriptionId)
        if (subscriptionId in goneSubscriptions) throw MollieResourceGoneException("gone $subscriptionId")
    }
}

class InMemoryMollieCustomerStore(
    seed: Map<java.util.UUID, String> = emptyMap(),
) : MollieCustomerStore {
    val saved = linkedMapOf<java.util.UUID, String>().apply { putAll(seed) }

    override suspend fun findCustomerId(userId: java.util.UUID): String? = saved[userId]

    override suspend fun findOrCreate(
        userId: java.util.UUID,
        lazyCreate: suspend () -> String,
    ): String = saved[userId] ?: lazyCreate().also { saved[userId] = it }
}
