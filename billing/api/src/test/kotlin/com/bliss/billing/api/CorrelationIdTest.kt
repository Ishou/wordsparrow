package com.bliss.billing.api

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.matches
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.util.concurrent.CopyOnWriteArrayList

class CorrelationIdTest {
    private val uuid = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

    private fun ApplicationTestBuilder.pingApplication() =
        application {
            installBillingRequestLogging()
            routing { get("/ping") { call.respondText("pong") } }
        }

    @Test
    fun `echoes the caller's X-Request-Id`() =
        testApplication {
            pingApplication()
            val response = client.get("/ping") { header("X-Request-Id", "test-id") }
            assertThat(response.headers["X-Request-Id"]).isEqualTo("test-id")
        }

    @Test
    fun `mints an id when X-Request-Id is absent`() =
        testApplication {
            pingApplication()
            val id = client.get("/ping").headers["X-Request-Id"]
            assertThat(id).isNotNull().matches(uuid)
        }

    @Test
    fun `replaces an oversized X-Request-Id`() =
        testApplication {
            pingApplication()
            val oversized = "x".repeat(129)
            val id = client.get("/ping") { header("X-Request-Id", oversized) }.headers["X-Request-Id"]
            assertThat(id).isNotNull().isNotEqualTo(oversized)
        }

    @Test
    fun `writes the id on the access log entry`() {
        val events = CopyOnWriteArrayList<ILoggingEvent>()
        val appender = ListAppender<ILoggingEvent>().apply { list = events }
        val accessLogger = LoggerFactory.getLogger("io.ktor.test") as Logger
        appender.start()
        accessLogger.addAppender(appender)
        try {
            testApplication {
                pingApplication()
                client.get("/ping") { header("X-Request-Id", "logged-id") }
            }
        } finally {
            accessLogger.detachAppender(appender)
        }
        val access = events.single { it.formattedMessage.contains("/ping") }
        assertThat(access.mdcPropertyMap["correlation_id"]).isEqualTo("logged-id")
    }
}
