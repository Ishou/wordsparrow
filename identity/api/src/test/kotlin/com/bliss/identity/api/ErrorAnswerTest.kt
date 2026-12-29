package com.bliss.identity.api

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.startsWith
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.bliss.identity.api.config.AppleClientConfig
import com.bliss.identity.api.config.GoogleClientConfig
import com.bliss.identity.api.config.IdentityApiConfig
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.request.receiveParameters
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.net.Socket

/** What a caller reads when a route did not answer itself. */
class ErrorAnswerTest {
    private val testConfig =
        IdentityApiConfig(
            port = 0,
            publicHost = "auth.wordsparrow.example",
            google = GoogleClientConfig("g-client", "g-secret"),
            apple =
                AppleClientConfig(
                    "a-svc",
                    "a-team",
                    "a-key",
                    "-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----",
                ),
            allowedReturnOrigins = listOf("https://wordsparrow.example"),
        )

    @Test
    fun `neither an invalid request nor an unexpected failure answers with its message`() =
        testApplication {
            application {
                module(Wiring.forTesting(), testConfig)
                routing {
                    get("/refuses") { throw IllegalArgumentException("a password") }
                    get("/fails") { error("a password") }
                }
            }

            val refused = client.get("/refuses")
            val failed = client.get("/fails")

            assertThat(refused.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(refused.bodyAsText()).contains("La requête est illisible ou incomplète.")
            assertThat(refused.bodyAsText()).doesNotContain("password")
            assertThat(failed.status).isEqualTo(HttpStatusCode.InternalServerError)
            assertThat(failed.bodyAsText()).doesNotContain("password")
        }

    @Test
    fun `a request that cannot be read is a 400 that the log does not quote`() =
        testApplication {
            val logger = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
            val logged = ListAppender<ILoggingEvent>().apply { start() }.also(logger::addAppender)
            application {
                module(Wiring.forTesting(), testConfig)
                routing {
                    post("/reads") { call.receiveParameters() }
                    post("/refuses") { throw BadRequestException("a password") }
                }
            }

            val answers =
                listOf(
                    client.post("/reads") {
                        contentType(ContentType.Application.FormUrlEncoded)
                        setBody("code=password%zz")
                    },
                    client.post("/reads") {
                        contentType(ContentType.Text.Plain)
                        setBody("password")
                    },
                    client.post("/refuses"),
                )
            logger.detachAppender(logged)

            answers.forEach {
                assertThat(it.status).isEqualTo(HttpStatusCode.BadRequest)
                assertThat(it.bodyAsText()).contains("La requête est illisible ou incomplète.")
            }
            assertThat(logged.list.mapNotNull { it.throwableProxy?.message }).isEmpty()
        }

    // The test client refuses to send such an address, so this one goes through a socket.
    @Test
    fun `an address that cannot be read is a 400`() {
        val server =
            embeddedServer(Netty, port = 0, host = "127.0.0.1") {
                module(Wiring.forTesting(), testConfig)
                routing { get("/reads/{name}") { } }
            }.start()
        try {
            val port =
                runBlocking {
                    server.engine
                        .resolvedConnectors()
                        .first()
                        .port
                }
            val answer =
                Socket("127.0.0.1", port).use {
                    it.soTimeout = 5_000
                    it.getOutputStream().write(
                        "GET /reads/password%zz HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n".toByteArray(),
                    )
                    it.getInputStream().readBytes().decodeToString()
                }

            assertThat(answer).startsWith("HTTP/1.1 400")
            assertThat(answer).contains("La requête est illisible ou incomplète.")
        } finally {
            server.stop()
        }
    }
}
