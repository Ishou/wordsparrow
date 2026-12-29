package com.bliss.billing.infrastructure.provider

import assertk.assertThat
import assertk.assertions.containsExactly
import com.mollie.mollie.Client
import com.mollie.mollie.models.components.Security
import com.mollie.mollie.utils.HTTPClient
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.io.IOException
import java.io.InputStream
import java.net.http.HttpRequest
import java.net.http.HttpResponse

class SdkMollieClientIdempotencyTest {
    @Test
    fun `createSubscription sends the idempotency key on the wire`() =
        runTest {
            val requests = mutableListOf<HttpRequest>()
            val transport =
                object : HTTPClient {
                    override fun send(request: HttpRequest): HttpResponse<InputStream> {
                        requests.add(request)
                        throw IOException("captured")
                    }
                }
            val sdk =
                Client
                    .builder()
                    .security(Security.builder().apiKey("test_dummy").build())
                    .client(transport)
                    .build()

            runCatching {
                SdkMollieClient(sdk).createSubscription(
                    customerId = "cst_x",
                    mandateId = "mdt_x",
                    amountValue = "2.00",
                    currency = "EUR",
                    interval = "1 month",
                    startDate = null,
                    description = "test",
                    webhookUrl = "https://api.test/v1/webhook",
                    metadata = emptyMap(),
                    idempotencyKey = "tr_1",
                )
            }

            assertThat(requests.flatMap { it.headers().allValues("Idempotency-Key") }.distinct()).containsExactly("tr_1")
        }
}
