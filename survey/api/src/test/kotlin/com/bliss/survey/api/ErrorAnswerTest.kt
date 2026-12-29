package com.bliss.survey.api

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.spi.ThrowableProxyUtil
import ch.qos.logback.core.read.ListAppender
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.request.receive
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory

/** What a caller reads when a route did not answer itself. */
class ErrorAnswerTest {
    @Test
    fun `neither an invalid request nor an unexpected failure answers with its message`() =
        testApplication {
            application {
                installSurveyErrorAnswers()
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
    fun `a body that cannot be read is a 400 that neither the caller nor the log reads again`() =
        testApplication {
            val logger = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
            val logged = ListAppender<ILoggingEvent>().apply { start() }.also(logger::addAppender)
            application {
                install(ContentNegotiation) { json() }
                installSurveyErrorAnswers()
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
