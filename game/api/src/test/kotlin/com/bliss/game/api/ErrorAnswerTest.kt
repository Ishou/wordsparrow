package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.spi.ThrowableProxyUtil
import ch.qos.logback.core.read.ListAppender
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.request.receive
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import io.ktor.server.websocket.webSocket
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory

/** What a caller reads when a route did not answer itself. */
class ErrorAnswerTest {
    @Test
    fun `an unexpected failure keeps its message for the log`() =
        testApplication {
            val logger = LoggerFactory.getLogger("com.bliss.game.api.Module") as Logger
            val logged = ListAppender<ILoggingEvent>().apply { start() }.also(logger::addAppender)
            application {
                module()
                routing { get("/fails") { error("a password") } }
            }

            val response = client.get("/fails")
            logger.detachAppender(logged)

            assertThat(response.status).isEqualTo(HttpStatusCode.InternalServerError)
            assertThat(response.headers[HttpHeaders.ContentType]).isEqualTo("application/problem+json")
            assertThat(response.bodyAsText()).contains("La requête n'a pas pu aboutir.")
            assertThat(response.bodyAsText()).doesNotContain("password")
            assertThat(logged.list.mapNotNull { it.throwableProxy?.message }).isEqualTo(listOf("a password"))
        }

    @Test
    fun `an invalid request is a 400 that does not quote it`() =
        testApplication {
            application {
                module()
                routing { get("/refuses") { throw IllegalArgumentException("a password") } }
            }

            val response = client.get("/refuses")

            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(response.bodyAsText()).contains("La requête est illisible ou incomplète.")
            assertThat(response.bodyAsText()).doesNotContain("password")
        }

    @Test
    fun `a failure on a socket closes it without its message`() =
        testApplication {
            application {
                module()
                routing { webSocket("/fails") { error("a password") } }
            }

            createClient { install(WebSockets) }.webSocket("/fails") {
                assertThat("${withTimeout(5_000) { closeReason.await() }}").doesNotContain("password")
            }
        }

    @Test
    fun `a body that cannot be read is a 400 that neither the caller nor the log reads again`() =
        testApplication {
            val logger = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
            val logged = ListAppender<ILoggingEvent>().apply { start() }.also(logger::addAppender)
            application {
                module()
                routing { post("/reads") { call.receive<Map<String, Int>>() } }
            }

            val response =
                client.post("/reads") {
                    contentType(ContentType.Application.Json)
                    setBody("{\"a\": \"a password\"}")
                }
            logger.detachAppender(logged)

            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(response.bodyAsText()).doesNotContain("password")
            val traces = logged.list.joinToString { it.formattedMessage + ThrowableProxyUtil.asString(it.throwableProxy) }
            assertThat(traces).doesNotContain("password")
        }
}
