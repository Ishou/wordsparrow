package com.bliss.billing.infrastructure.provider

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEqualTo
import com.mollie.mollie.Client
import com.mollie.mollie.models.components.Security
import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.net.InetSocketAddress

class SdkMollieClientListSubscriptionsTest {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val url get() = "http://127.0.0.1:${server.address.port}"
    private val queries = mutableListOf<String?>()
    private var answer: (String?) -> Pair<Int, String> = { error("no answer set") }

    @BeforeEach
    fun start() {
        server.createContext("/v2/subscriptions") { exchange ->
            queries += exchange.requestURI.query
            val (status, body) = answer(exchange.requestURI.query)
            exchange.responseHeaders.add("Content-Type", "application/hal+json")
            exchange.sendResponseHeaders(status, body.toByteArray().size.toLong())
            exchange.responseBody.use { it.write(body.toByteArray()) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun client() =
        SdkMollieClient(
            Client
                .builder()
                .security(Security.builder().apiKey("test_dummy").build())
                .serverURL(url)
                .build(),
        )

    private fun page(
        id: String,
        next: String?,
    ): String {
        val nextLink = next?.let { """{"href":"$url/v2/subscriptions?from=$it&limit=250","type":"application/hal+json"}""" }
        return """{"count":1,"_embedded":{"subscriptions":[{"resource":"subscription","id":"$id","mode":"test",
            "status":"active","amount":{"currency":"EUR","value":"2.00"},"interval":"1 month","startDate":"2026-12-01",
            "description":"Abonnement","customerId":"cst_1","createdAt":"2026-11-01T10:00:00+00:00",
            "_links":{"self":{"href":"$url/x","type":"application/hal+json"},
            "customer":{"href":"$url/x","type":"application/hal+json"},
            "profile":{"href":"$url/x","type":"application/hal+json"}}}]},
            "_links":{"self":{"href":"$url/x","type":"application/hal+json"},"previous":null,"next":$nextLink,
            "documentation":{"href":"$url/x","type":"text/html"}}}"""
    }

    @Test
    fun `follows every page, in the largest size Mollie serves`() =
        runTest {
            answer = { query -> 200 to if (query.orEmpty().contains("from=sub_2")) page("sub_2", null) else page("sub_1", "sub_2") }

            val subscriptions = client().listAllSubscriptions()

            assertThat(subscriptions.map { it.id }).containsExactly("sub_1", "sub_2")
            assertThat(queries.first().orEmpty().contains("limit=250")).isEqualTo(true)
        }

    @Test
    fun `a refused page fails the listing instead of returning part of it`() =
        runTest {
            answer = { query ->
                if (query.orEmpty().contains("from=")) {
                    429 to
                        """{"status":429,"title":"Too Many Requests","detail":"Slow down","_links":{"documentation":{"href":"$url/x","type":"text/html"}}}"""
                } else {
                    200 to page("sub_1", "sub_2")
                }
            }

            assertThrows<Exception> { client().listAllSubscriptions() }
            assertThat(queries.size).isEqualTo(2)
        }
}
