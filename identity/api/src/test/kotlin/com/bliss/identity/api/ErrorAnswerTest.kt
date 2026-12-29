package com.bliss.identity.api

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import com.bliss.identity.api.config.AppleClientConfig
import com.bliss.identity.api.config.GoogleClientConfig
import com.bliss.identity.api.config.IdentityApiConfig
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import org.junit.jupiter.api.Test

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
}
