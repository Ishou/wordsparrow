package com.bliss.grid.api

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import org.junit.jupiter.api.Test
import java.util.UUID

/** What a caller reads when a route did not answer itself. */
class ErrorAnswerTest {
    private val path = "/v1/puzzles/${UUID.randomUUID()}/validate"

    @Test
    fun `an unreadable request is a 400 that names nothing of the server`() =
        testApplication {
            application { module() }
            val answers =
                listOf(null, "", "{", """{"cells":3}""").map { body ->
                    client.post(path) {
                        if (body != null) {
                            header(HttpHeaders.ContentType, "application/json")
                            setBody(body)
                        }
                    }
                } + client.post(path) { setBody("cells") } +
                    client.get("/v1/puzzles/${UUID.randomUUID()}") { header(HttpHeaders.Cookie, "__Secure-ws_session=%zz") }

            assertThat(answers.map { it.status }).isEqualTo(List(6) { HttpStatusCode.BadRequest })
            answers.forEach {
                assertThat(it.bodyAsText()).contains("Requête invalide")
                assertThat(it.bodyAsText()).doesNotContain("bliss.grid")
            }
        }

    @Test
    fun `an unexpected failure keeps its message for the log`() =
        testApplication {
            application {
                module()
                routing { get("/fails") { error("a password") } }
            }

            val response = client.get("/fails")

            assertThat(response.status).isEqualTo(HttpStatusCode.InternalServerError)
            assertThat(response.headers[HttpHeaders.ContentType]).isEqualTo("application/problem+json")
            assertThat(response.bodyAsText()).doesNotContain("password")
        }
}
