package com.bliss.billing.infrastructure.provider

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.billing.application.ports.NoValidMandateException
import com.bliss.billing.application.ports.ReactivationCadenceUnresolvableException
import com.bliss.billing.domain.BillingSource
import com.bliss.billing.domain.Cadence
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

class MollieBillingAdapterTest {
    private val userId = UUID.fromString("018f9d4e-0000-7000-8000-000000000001")
    private val tier = Tier.of("premium")
    private val config =
        MollieConfig(
            apiKey = "test_dummy",
            currency = "EUR",
            description = "WordSparrow abonnement",
            successUrl = "https://app.test/merci",
            cancelUrl = "https://app.test/abonnement",
            webhookUrl = "https://api.test/v1/billing/webhook",
        )
    private val clock = Clock.fixed(Instant.parse("2026-07-04T10:00:00Z"), ZoneOffset.UTC)

    private fun adapter(
        client: FakeMollieClient,
        store: InMemoryMollieCustomerStore,
    ) = MollieBillingAdapter(client, store, config, clock)

    private fun metadata(cadence: String = "monthly") = mapOf("userId" to userId.toString(), "tier" to "premium", "cadence" to cadence)

    @Test
    fun `createCheckout creates a customer when absent and returns hosted urls`() =
        runTest {
            val client = FakeMollieClient().apply { nextCustomerId = "cust_new" }
            val store = InMemoryMollieCustomerStore()

            val urls = adapter(client, store).createCheckout(userId, tier, Cadence.MONTHLY, "player@example.com")

            assertThat(urls.checkoutUrl).isEqualTo("https://checkout.test/1")
            assertThat(urls.successUrl).isEqualTo(config.successUrl)
            assertThat(urls.cancelUrl).isEqualTo(config.cancelUrl)
            assertThat(client.createdCustomers).containsExactly(userId.toString())
            assertThat(client.createdCustomerEmails).containsExactly("player@example.com")
            assertThat(store.saved[userId]).isEqualTo("cust_new")
            assertThat(client.lastPaymentCustomerId).isEqualTo("cust_new")
            assertThat(client.lastPaymentMetadata).isEqualTo(metadata())
            assertThat(client.lastPaymentAmount).isEqualTo("2.00")
        }

    @Test
    fun `createCheckout stamps the chosen cadence into the first payment metadata`() =
        runTest {
            val client = FakeMollieClient()

            adapter(client, InMemoryMollieCustomerStore()).createCheckout(userId, tier, Cadence.YEARLY, null)

            assertThat(client.lastPaymentMetadata).isEqualTo(metadata("yearly"))
        }

    @Test
    fun `createCheckout charges the cadence price as the first payment so annual is not the monthly rate`() =
        runTest {
            val monthly = FakeMollieClient()
            adapter(monthly, InMemoryMollieCustomerStore()).createCheckout(userId, tier, Cadence.MONTHLY, null)
            assertThat(monthly.lastPaymentAmount).isEqualTo("2.00")

            val yearly = FakeMollieClient()
            adapter(yearly, InMemoryMollieCustomerStore()).createCheckout(userId, tier, Cadence.YEARLY, null)
            assertThat(yearly.lastPaymentAmount).isEqualTo("20.00")
        }

    @Test
    fun `createCheckout discloses the cadence price and automatic renewal in the checkout description`() =
        runTest {
            val client = FakeMollieClient()

            adapter(client, InMemoryMollieCustomerStore()).createCheckout(userId, tier, Cadence.YEARLY, null)

            assertThat(client.lastPaymentDescription).isEqualTo("WordSparrow abonnement — 20 €/an, renouvellement automatique")
        }

    @Test
    fun `createCheckout creates the customer with no email when the caller has none`() =
        runTest {
            val client = FakeMollieClient().apply { nextCustomerId = "cust_new" }

            adapter(client, InMemoryMollieCustomerStore()).createCheckout(userId, tier, Cadence.MONTHLY, null)

            assertThat(client.createdCustomerEmails).containsExactly(null)
        }

    @Test
    fun `createCheckout reuses the stored customer for a returning user`() =
        runTest {
            val client = FakeMollieClient()
            val store = InMemoryMollieCustomerStore(mapOf(userId to "cust_existing"))

            adapter(client, store).createCheckout(userId, tier, Cadence.MONTHLY, null)

            assertThat(client.createdCustomers).isEmpty()
            assertThat(client.lastPaymentCustomerId).isEqualTo("cust_existing")
        }

    @Test
    fun `createCheckout fails when the provider returns no checkout url`() =
        runTest {
            val client =
                FakeMollieClient().apply {
                    firstPayment = firstPayment.copy(checkoutUrl = null)
                }
            val result = runCatching { adapter(client, InMemoryMollieCustomerStore()).createCheckout(userId, tier, Cadence.MONTHLY, null) }
            assertThat(result.exceptionOrNull()).isNotNull().isInstanceOf(IllegalArgumentException::class)
        }

    @Test
    fun `createSubscription creates the recurring subscription against the first payment mandate`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata(), mandateId = "mdt_1")
            val nextPayment = Instant.parse("2026-07-29T00:00:00Z")
            client.nextSubscription = MollieSubscription("sub_y", "cust_x", "active", nextPayment, metadata())

            val state = adapter(client, InMemoryMollieCustomerStore()).createSubscription(userId, "tr_1", tier)

            assertThat(client.lastSubscriptionMandateId).isEqualTo("mdt_1")
            assertThat(client.lastSubscriptionInterval).isEqualTo("1 month")
            assertThat(state.externalRef).isEqualTo("cust_x:sub_y")
            assertThat(state.userId).isEqualTo(userId)
            assertThat(state.tier).isEqualTo(tier)
            assertThat(state.status).isEqualTo(SubscriptionStatus.ACTIVE)
            assertThat(state.source).isEqualTo(BillingSource.MOLLIE)
            assertThat(state.periodEnd).isEqualTo(nextPayment)
        }

    @Test
    fun `createSubscription records the customer who paid when none is on file, and keeps the one on file`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata(), mandateId = "mdt_1")
            val none = InMemoryMollieCustomerStore()
            val newer = InMemoryMollieCustomerStore(mapOf(userId to "cust_newer"))

            listOf(none, newer).forEach { adapter(client, it).createSubscription(userId, "tr_1", tier) }

            assertThat(none.saved[userId]).isEqualTo("cust_x")
            assertThat(newer.saved[userId]).isEqualTo("cust_newer")
        }

    @Test
    fun `createSubscription bills the monthly amount and interval for a monthly first payment`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata("monthly"), mandateId = "mdt_1")

            adapter(client, InMemoryMollieCustomerStore()).createSubscription(userId, "tr_1", tier)

            assertThat(client.lastSubscriptionAmount).isEqualTo("2.00")
            assertThat(client.lastSubscriptionInterval).isEqualTo("1 month")
            assertThat(client.lastSubscriptionMetadata).isEqualTo(metadata("monthly"))
            // First payment (2026-07-04) covers period one; the recurring charge starts one interval later, not today.
            assertThat(client.lastSubscriptionStartDate).isEqualTo(LocalDate.parse("2026-08-04"))
        }

    @Test
    fun `createSubscription bills the yearly amount and interval for a yearly first payment`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata("yearly"), mandateId = "mdt_1")

            adapter(client, InMemoryMollieCustomerStore()).createSubscription(userId, "tr_1", tier)

            assertThat(client.lastSubscriptionAmount).isEqualTo("20.00")
            assertThat(client.lastSubscriptionInterval).isEqualTo("12 months")
            assertThat(client.lastSubscriptionMetadata).isEqualTo(metadata("yearly"))
            // Annual first payment (2026-07-04) covers year one; the recurring charge starts twelve months later.
            assertThat(client.lastSubscriptionStartDate).isEqualTo(LocalDate.parse("2027-07-04"))
        }

    @Test
    fun `createSubscription defaults to monthly when the first payment carries no cadence`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] =
                MolliePayment(
                    "tr_1",
                    "paid",
                    null,
                    "cust_x",
                    null,
                    mapOf("userId" to userId.toString(), "tier" to "premium"),
                    mandateId = "mdt_1",
                )

            adapter(client, InMemoryMollieCustomerStore()).createSubscription(userId, "tr_1", tier)

            assertThat(client.lastSubscriptionAmount).isEqualTo("2.00")
            assertThat(client.lastSubscriptionInterval).isEqualTo("1 month")
        }

    @Test
    fun `createSubscription fails when the first payment established no mandate`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata(), mandateId = null)

            val result = runCatching { adapter(client, InMemoryMollieCustomerStore()).createSubscription(userId, "tr_1", tier) }

            assertThat(result.exceptionOrNull()).isNotNull().isInstanceOf(IllegalArgumentException::class)
            assertThat(client.createdSubscriptions).isEmpty()
        }

    @Test
    fun `createSubscription opens one subscription per first payment`() =
        runTest {
            val client = FakeMollieClient()
            for (id in listOf("tr_1", "tr_2")) {
                client.payments[id] = MolliePayment(id, "paid", null, "cust_x", null, metadata(), mandateId = "mdt_1")
            }
            val adapter = adapter(client, InMemoryMollieCustomerStore())

            repeat(2) { adapter.createSubscription(userId, "tr_1", tier) }
            assertThat(client.createdSubscriptions.size).isEqualTo(1)

            adapter.createSubscription(userId, "tr_2", tier)
            assertThat(client.createdSubscriptions.size).isEqualTo(2)
        }

    @Test
    fun `createSubscription starts one interval after the later of today and the period already paid`() =
        runTest {
            val payment = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata(), mandateId = "mdt_1")
            val expected =
                mapOf(
                    null to "2026-08-04",
                    Instant.parse("2026-07-01T00:00:00Z") to "2026-08-04",
                    Instant.parse("2026-07-20T00:00:00Z") to "2026-08-20",
                )

            for ((paidUntil, start) in expected) {
                val client = FakeMollieClient().apply { payments["tr_1"] = payment }
                adapter(client, InMemoryMollieCustomerStore()).createSubscription(userId, "tr_1", tier, paidUntil)
                assertThat(client.lastSubscriptionStartDate).isEqualTo(LocalDate.parse(start))
            }
        }

    @Test
    fun `fetchByReference maps a paid first payment to an active state keyed by the payment id`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, metadata())

            val state = adapter(client, InMemoryMollieCustomerStore()).fetchByReference("tr_1")

            assertThat(state).isNotNull()
            assertThat(state!!.status).isEqualTo(SubscriptionStatus.ACTIVE)
            assertThat(state.externalRef).isEqualTo("tr_1")
            assertThat(state.userId).isEqualTo(userId)
            assertThat(state.tier).isEqualTo(tier)
            assertThat(state.source).isEqualTo(BillingSource.MOLLIE)
            assertThat(state.periodEnd).isNull()
        }

    @Test
    fun `fetchByReference keys a paid payment with a subscription by the customer-subscription composite`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", "sub_y", metadata())

            val state = adapter(client, InMemoryMollieCustomerStore()).fetchByReference("tr_1")

            assertThat(state!!.externalRef).isEqualTo("cust_x:sub_y")
        }

    @Test
    fun `fetchByReference returns null for a not-yet-paid payment`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "open", "https://checkout", "cust_x", null, metadata())

            assertThat(adapter(client, InMemoryMollieCustomerStore()).fetchByReference("tr_1")).isNull()
        }

    @Test
    fun `fetchByReference maps a failed payment to expired`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "failed", null, "cust_x", null, metadata())

            assertThat(adapter(client, InMemoryMollieCustomerStore()).fetchByReference("tr_1")!!.status)
                .isEqualTo(SubscriptionStatus.EXPIRED)
        }

    @Test
    fun `fetchByReference returns null when the provider has no such resource`() =
        runTest {
            assertThat(adapter(FakeMollieClient(), InMemoryMollieCustomerStore()).fetchByReference("tr_missing")).isNull()
        }

    @Test
    fun `fetchByReference returns null when payment metadata cannot identify the user`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] = MolliePayment("tr_1", "paid", null, "cust_x", null, emptyMap())

            assertThat(adapter(client, InMemoryMollieCustomerStore()).fetchByReference("tr_1")).isNull()
        }

    @Test
    fun `fetchByReference returns null when payment metadata has an invalid tier value`() =
        runTest {
            val client = FakeMollieClient()
            client.payments["tr_1"] =
                MolliePayment(
                    "tr_1",
                    "paid",
                    null,
                    "cust_x",
                    null,
                    mapOf("userId" to userId.toString(), "tier" to "PREMIUM"),
                )

            assertThat(adapter(client, InMemoryMollieCustomerStore()).fetchByReference("tr_1")).isNull()
        }

    @Test
    fun `fetchByReference resolves a subscription composite to its authoritative state`() =
        runTest {
            val client = FakeMollieClient()
            val nextPayment = Instant.parse("2026-07-29T00:00:00Z")
            client.subscriptions["sub_y"] = MollieSubscription("sub_y", "cust_x", "active", nextPayment, metadata())

            val state = adapter(client, InMemoryMollieCustomerStore()).fetchByReference("cust_x:sub_y")

            assertThat(state!!.status).isEqualTo(SubscriptionStatus.ACTIVE)
            assertThat(state.externalRef).isEqualTo("cust_x:sub_y")
            assertThat(state.periodEnd).isEqualTo(nextPayment)
        }

    @Test
    fun `fetchByReference maps a suspended subscription to past due`() =
        runTest {
            val client = FakeMollieClient()
            client.subscriptions["sub_y"] = MollieSubscription("sub_y", "cust_x", "suspended", null, metadata())

            assertThat(adapter(client, InMemoryMollieCustomerStore()).fetchByReference("cust_x:sub_y")!!.status)
                .isEqualTo(SubscriptionStatus.PAST_DUE)
        }

    @Test
    fun `cancel cancels the mollie subscription parsed from the composite reference`() =
        runTest {
            val client = FakeMollieClient()

            adapter(client, InMemoryMollieCustomerStore()).cancel("cust_x:sub_y")

            assertThat(client.cancelCalls).containsExactly("cust_x" to "sub_y")
        }

    @Test
    fun `cancel is idempotent when the provider reports the subscription already gone`() =
        runTest {
            val client = FakeMollieClient().apply { goneSubscriptions.add("sub_y") }

            adapter(client, InMemoryMollieCustomerStore()).cancel("cust_x:sub_y")

            assertThat(client.cancelCalls).containsExactly("cust_x" to "sub_y")
        }

    @Test
    fun `cancel is a no-op when the reference has no provider subscription yet`() =
        runTest {
            val client = FakeMollieClient()

            adapter(client, InMemoryMollieCustomerStore()).cancel("tr_first")

            assertThat(client.cancelCalls).isEmpty()
        }

    @Test
    fun `listActiveSubscriptions keeps live provider statuses and drops terminal ones`() =
        runTest {
            val client =
                FakeMollieClient().apply {
                    allSubscriptions =
                        listOf(
                            MollieSubscription("sub_a", "cust_1", "active", null, metadata()),
                            MollieSubscription("sub_b", "cust_2", "suspended", null, metadata()),
                            MollieSubscription("sub_c", "cust_3", "canceled", null, metadata()),
                            MollieSubscription("sub_d", "cust_4", "completed", null, metadata()),
                            MollieSubscription("sub_e", "cust_5", "pending", null, metadata()),
                        )
                }

            val refs = adapter(client, InMemoryMollieCustomerStore()).listActiveSubscriptions()

            assertThat(refs.map { it.externalRef }).containsExactly("cust_1:sub_a", "cust_2:sub_b")
            assertThat(refs.first().userId).isEqualTo(userId)
        }

    @Test
    fun `reactivate reuses a valid mandate and creates a deferred no-charge recurring subscription`() =
        runTest {
            val client = FakeMollieClient()
            client.mandatesByCustomer["cust_x"] =
                listOf(MollieMandate("mdt_invalid", "invalid"), MollieMandate("mdt_valid", "valid"))
            client.subscriptions["sub_old"] = MollieSubscription("sub_old", "cust_x", "canceled", null, metadata("yearly"))
            val nextPayment = Instant.parse("2026-08-01T00:00:00Z")
            client.nextSubscription = MollieSubscription("sub_new", "cust_x", "active", nextPayment, metadata("yearly"))
            val startDate = Instant.parse("2026-08-01T00:00:00Z")

            val state = adapter(client, InMemoryMollieCustomerStore()).reactivate(userId, "cust_x:sub_old", tier, startDate)

            assertThat(client.lastListMandatesCustomerId).isEqualTo("cust_x")
            assertThat(client.lastSubscriptionMandateId).isEqualTo("mdt_valid")
            // No first payment is created; only the recurring subscription, deferred to the current period end.
            assertThat(client.lastSubscriptionStartDate).isEqualTo(LocalDate.parse("2026-08-01"))
            assertThat(client.lastSubscriptionAmount).isEqualTo("20.00")
            assertThat(client.lastSubscriptionInterval).isEqualTo("12 months")
            assertThat(state.externalRef).isEqualTo("cust_x:sub_new")
            assertThat(state.status).isEqualTo(SubscriptionStatus.ACTIVE)
            assertThat(state.periodEnd).isEqualTo(nextPayment)
        }

    @Test
    fun `reactivate binds the most recent valid mandate so a refreshed card wins`() =
        runTest {
            val client = FakeMollieClient()
            client.mandatesByCustomer["cust_x"] =
                listOf(
                    MollieMandate("mdt_old", "valid", Instant.parse("2026-01-01T00:00:00Z")),
                    MollieMandate("mdt_new", "valid", Instant.parse("2026-06-01T00:00:00Z")),
                    MollieMandate("mdt_invalid", "invalid", Instant.parse("2026-07-01T00:00:00Z")),
                )
            client.subscriptions["sub_old"] = MollieSubscription("sub_old", "cust_x", "canceled", null, metadata("monthly"))

            adapter(client, InMemoryMollieCustomerStore())
                .reactivate(userId, "cust_x:sub_old", tier, Instant.parse("2026-08-01T00:00:00Z"))

            assertThat(client.lastSubscriptionMandateId).isEqualTo("mdt_new")
        }

    @Test
    fun `reactivate fails rather than downgrade when the old subscription cadence is unreadable`() =
        runTest {
            val client = FakeMollieClient()
            client.mandatesByCustomer["cust_x"] = listOf(MollieMandate("mdt_valid", "valid"))
            val startDate = Instant.parse("2026-08-01T00:00:00Z")

            val result =
                runCatching {
                    adapter(client, InMemoryMollieCustomerStore()).reactivate(userId, "cust_x:sub_old", tier, startDate)
                }

            assertThat(result.exceptionOrNull()).isNotNull().isInstanceOf(ReactivationCadenceUnresolvableException::class)
            assertThat(client.createdSubscriptions).isEmpty()
        }

    @Test
    fun `reactivate fails rather than downgrade when the ref cannot identify the old subscription`() =
        runTest {
            val client = FakeMollieClient()
            client.mandatesByCustomer["cust_stored"] = listOf(MollieMandate("mdt_valid", "valid"))
            val store = InMemoryMollieCustomerStore(mapOf(userId to "cust_stored"))

            val result =
                runCatching {
                    adapter(client, store).reactivate(userId, "tr_first", tier, Instant.parse("2026-08-01T00:00:00Z"))
                }

            // The customer still resolves from the store, but a non-composite ref hides the old cadence, so we fail closed rather than guess monthly.
            assertThat(client.lastListMandatesCustomerId).isEqualTo("cust_stored")
            assertThat(result.exceptionOrNull()).isNotNull().isInstanceOf(ReactivationCadenceUnresolvableException::class)
            assertThat(client.createdSubscriptions).isEmpty()
        }

    @Test
    fun `reactivate fails with no valid mandate when the customer has none`() =
        runTest {
            val client = FakeMollieClient()
            client.mandatesByCustomer["cust_x"] = listOf(MollieMandate("mdt_invalid", "invalid"))

            val result =
                runCatching {
                    adapter(
                        client,
                        InMemoryMollieCustomerStore(),
                    ).reactivate(userId, "cust_x:sub_old", tier, Instant.parse("2026-08-01T00:00:00Z"))
                }

            assertThat(result.exceptionOrNull()).isNotNull().isInstanceOf(NoValidMandateException::class)
            assertThat(client.createdSubscriptions).isEmpty()
        }

    @Test
    fun `fetchCustomerEmail resolves the mollie customer id and returns its email`() =
        runTest {
            val client = FakeMollieClient().apply { customerEmails["cust_1"] = "joueur@example.com" }
            val store = InMemoryMollieCustomerStore(mapOf(userId to "cust_1"))

            assertThat(adapter(client, store).fetchCustomerEmail(userId)).isEqualTo("joueur@example.com")
        }

    @Test
    fun `fetchCustomerEmail is null when the user has no mollie customer`() =
        runTest {
            assertThat(adapter(FakeMollieClient(), InMemoryMollieCustomerStore()).fetchCustomerEmail(userId)).isEqualTo(null)
        }

    private val chargeDay = LocalDate.parse("2026-07-04")

    private fun date(raw: String): Instant = Instant.parse("${raw}T00:00:00Z")

    private fun recurring(
        status: String = "active",
        next: String? = null,
        cadence: String = "monthly",
        canceledAt: String? = null,
        start: LocalDate = chargeDay.minusMonths(5),
    ) = FakeMollieClient().apply {
        payments["tr_9"] = MolliePayment("tr_9", "paid", null, "cust_x", "sub_y", metadata(cadence))
        subscriptions["sub_y"] =
            MollieSubscription(
                "sub_y",
                "cust_x",
                status,
                next?.let(::date),
                metadata(cadence),
                startDate = start,
                canceledAt = canceledAt?.let(Instant::parse),
            )
    }

    private suspend fun FakeMollieClient.periodEndOf(ref: String): Instant? =
        adapter(this, InMemoryMollieCustomerStore()).fetchByReference(ref)!!.periodEnd

    @Test
    fun `a paid recurring payment carries the next charge date of its subscription`() =
        runTest {
            assertThat(recurring(next = "2026-08-04").periodEndOf("tr_9")).isEqualTo(date("2026-08-04"))
        }

    @Test
    fun `a next charge date not yet moved past the charge day counts one interval further`() =
        runTest {
            assertThat(recurring(next = "2026-07-04").periodEndOf("tr_9")).isEqualTo(date("2026-08-04"))
            val yearly = recurring(next = "2026-07-04", cadence = "yearly", start = chargeDay)
            assertThat(yearly.periodEndOf("tr_9")).isEqualTo(date("2027-07-04"))
        }

    @Test
    fun `a failed recurring payment opens no new period`() =
        runTest {
            val client = recurring(next = "2026-08-04")
            client.payments["tr_9"] = client.payments.getValue("tr_9").copy(status = "failed")

            assertThat(client.periodEndOf("tr_9")).isNull()
        }

    @Test
    fun `a cancelled subscription ends on the first charge it no longer takes`() =
        runTest {
            val cancelled = recurring(status = "canceled", canceledAt = "2026-06-20T08:00:00Z")
            assertThat(cancelled.periodEndOf("cust_x:sub_y")).isEqualTo(date("2026-07-04"))

            val beforeFirstCharge =
                recurring(status = "canceled", canceledAt = "2026-06-20T08:00:00Z", start = LocalDate.parse("2026-07-31"))
            assertThat(beforeFirstCharge.periodEndOf("cust_x:sub_y")).isEqualTo(date("2026-07-31"))
        }
}
