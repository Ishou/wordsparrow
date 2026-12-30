package com.bliss.billing.infrastructure.provider

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import com.bliss.billing.application.ports.PaymentStanding
import com.mollie.mollie.Client
import com.mollie.mollie.models.components.Security
import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.util.UUID

class SdkMollieClientUnreadableNextPageTest {
    private val userId = UUID.randomUUID()

    @Test
    fun `a next page without a cursor, or an empty list of someone else, proves nothing`() =
        runTest {
            val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
            val url = "http://127.0.0.1:${server.address.port}"
            val link = """{"href":"$url/x","type":"application/hal+json"}"""
            val payments =
                """{"count":1,"_embedded":{"payments":[{"resource":"payment","id":"tr_1","mode":"test","description":"a",
                "amount":{"currency":"EUR","value":"2.00"},"sequenceType":"first","status":"expired","profileId":"pfl_1",
                "createdAt":"2026-10-01T10:00:00+00:00","_links":{"self":$link,"dashboard":$link}}]},
                "_links":{"self":$link,"previous":null,"next":NEXT,"documentation":$link}}"""
            val none =
                """{"count":0,"_embedded":{"payments":[]},"_links":{"self":SELF,"previous":null,"next":null,"documentation":$link}}"""
            var body = payments
            var next = "null"
            server.createContext("/") { exchange ->
                val bytes = body.replace("NEXT", next).toByteArray()
                exchange.responseHeaders.add("Content-Type", "application/hal+json")
                exchange.sendResponseHeaders(200, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            }
            server.start()
            try {
                val sdk =
                    Client
                        .builder()
                        .security(Security.builder().apiKey("test_dummy").build())
                        .serverURL(url)
                        .build()
                val overHttp = MolliePaymentHistory(SdkMollieClient(sdk), InMemoryMollieCustomerStore(mapOf(userId to "cust_1")))
                assertThat(overHttp.standingOf(userId)).isEqualTo(PaymentStanding.NEVER_TAKEN)

                next = link
                assertThat(overHttp.standingOf(userId)).isEqualTo(PaymentStanding.UNKNOWN)

                // An empty list settles the question only when it is this customer's.
                body = none.replace("SELF", link.replace("/x", "/v2/customers/cust_1/payments?limit=250"))
                assertThat(overHttp.standingOf(userId)).isEqualTo(PaymentStanding.NEVER_TAKEN)
                body = none.replace("SELF", link.replace("/x", "/v2/customers/cust_10/payments?limit=250"))
                assertThat(overHttp.standingOf(userId)).isEqualTo(PaymentStanding.UNKNOWN)
                body = ""
                assertThat(runCatching { overHttp.standingOf(userId) }.getOrNull()).isNotEqualTo(PaymentStanding.NEVER_TAKEN)
            } finally {
                server.stop(0)
            }
        }
}
