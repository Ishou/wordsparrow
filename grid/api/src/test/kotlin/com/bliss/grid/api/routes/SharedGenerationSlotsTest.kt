package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.isEqualTo
import com.bliss.grid.api.module
import com.sun.net.httpserver.HttpServer
import io.ktor.client.request.cookie
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.config.MapApplicationConfig
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.time.Duration.Companion.seconds

/** The whole server against a stand-in identity service: a player's two kinds of grids take the same slot (ADR-0132). */
class SharedGenerationSlotsTest {
    private val asked = AtomicInteger()
    private val searchDone = CompletableDeferred<Unit>()
    private val secondRefused = CountDownLatch(1)

    // The second question is the check made before storing, while the slot is still held.
    private fun identity(): HttpServer =
        HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            executor = Executors.newCachedThreadPool { Thread(it).apply { isDaemon = true } }
            createContext("/v1/auth/whoami") { exchange ->
                if (asked.incrementAndGet() == 2) {
                    searchDone.complete(Unit)
                    secondRefused.await(60, TimeUnit.SECONDS)
                }
                val account = """{"userId":"${UUID(1, 1)}","displayName":"Camille","capabilities":["grilles:generate"]}""".toByteArray()
                exchange.sendResponseHeaders(200, account.size.toLong())
                exchange.responseBody.use { it.write(account) }
            }
            start()
        }

    private suspend fun ApplicationTestBuilder.create(
        kind: String,
        body: String,
    ): HttpResponse =
        client.post("/v1/puzzles/$kind") {
            cookie("__Secure-ws_session", "c")
            header(HttpHeaders.ContentType, "application/json")
            setBody(body)
        }

    @Test
    fun `an account building a custom grid is refused a grid of its own words`() {
        val identity = identity()
        try {
            testApplication {
                environment { config = MapApplicationConfig("identity.apiBaseUrl" to "http://127.0.0.1:${identity.address.port}") }
                application { module() }
                coroutineScope {
                    val custom = async { create("custom", """{"width":7,"height":7,"confirmWords":true}""") }
                    withTimeout(60.seconds) { searchDone.await() }
                    val refused = create("authored", WORDS)
                    secondRefused.countDown()

                    assertThat(refused.status).isEqualTo(HttpStatusCode.TooManyRequests)
                    assertThat(refused.bodyAsText()).contains("generation-in-progress")
                    assertThat(custom.await().status).isEqualTo(HttpStatusCode.Created)
                }
            }
        } finally {
            identity.stop(0)
        }
    }

    private companion object {
        const val WORDS =
            """{"entries":[{"word":"kayak","clue":"Bateau"},{"word":"jazz","clue":"Musique"},{"word":"wagon","clue":"Voiture"}]}"""
    }
}
