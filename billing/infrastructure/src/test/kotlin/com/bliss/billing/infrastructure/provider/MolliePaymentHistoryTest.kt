package com.bliss.billing.infrastructure.provider

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.billing.application.ports.PaymentStanding
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import java.time.Instant
import java.util.UUID

class MolliePaymentHistoryTest {
    private val userId = UUID.randomUUID()
    private val client = FakeMollieClient()
    private val history = MolliePaymentHistory(client, InMemoryMollieCustomerStore(mapOf(userId to "cust_1")))
    private val start = Instant.parse("2026-06-29T14:00:00Z")

    @ParameterizedTest
    @CsvSource(
        "expired, NEVER_TAKEN",
        "expired canceled failed, NEVER_TAKEN",
        "expired paid, TAKEN",
        "open paid, TAKEN",
        "authorized, TAKEN",
        "expired open, MAY_STILL_BE_TAKEN",
        "pending, MAY_STILL_BE_TAKEN",
        "expired something-new, UNKNOWN",
    )
    fun `the standing covers every payment of the user`(
        statuses: String,
        expected: PaymentStanding,
    ) = runTest {
        client.customerPayments = page(statuses.split(" "))

        assertThat(history.standingOf(userId)).isEqualTo(expected)
    }

    @Test
    fun `a payment date proves a payment whatever the status`() =
        runTest {
            client.customerPayments = MolliePaymentPage(listOf(record("canceled", paidAt = start)), null)

            assertThat(history.standingOf(userId)).isEqualTo(PaymentStanding.TAKEN)
        }

    @Test
    fun `an old payment on a later page counts`() =
        runTest {
            client.paymentPages = mapOf(null to page(listOf("expired"), next = "tr_2"), "tr_2" to page(listOf("paid")))

            assertThat(history.standingOf(userId)).isEqualTo(PaymentStanding.TAKEN)
        }

    @Test
    fun `a list that cannot be read to its end proves nothing`() =
        runTest {
            client.paymentPages = mapOf(null to page(listOf("expired"), next = "tr_2"), "tr_2" to page(emptyList()))
            assertThat(history.standingOf(userId)).isEqualTo(PaymentStanding.UNKNOWN)

            client.paymentPages = mapOf(null to page(listOf("expired"), next = "tr_2"), "tr_2" to page(listOf("expired"), next = "tr_2"))
            assertThat(history.standingOf(userId)).isEqualTo(PaymentStanding.UNKNOWN)
        }

    @Test
    fun `a whole list without a payment proves that nothing was taken`() =
        runTest {
            assertThat(history.standingOf(userId)).isEqualTo(PaymentStanding.NEVER_TAKEN)

            client.customerPayments = MolliePaymentPage(emptyList(), null, incomplete = true)
            assertThat(history.standingOf(userId)).isEqualTo(PaymentStanding.UNKNOWN)
        }

    @Test
    fun `a player without a customer never started a payment`() =
        runTest {
            assertThat(history.standingOf(UUID.randomUUID())).isEqualTo(PaymentStanding.NO_CUSTOMER)
        }

    private fun page(
        statuses: List<String>,
        next: String? = null,
    ) = MolliePaymentPage(statuses.map { record(it) }, next)

    private fun record(
        status: String,
        paidAt: Instant? = null,
    ) = MolliePaymentRecord("2.00", "EUR", status, paidAt, start)
}
