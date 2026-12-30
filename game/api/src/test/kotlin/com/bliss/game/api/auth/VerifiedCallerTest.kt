package com.bliss.game.api.auth

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.IdentityUnavailableException
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.UserId
import io.ktor.client.request.cookie
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.install
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import org.junit.jupiter.api.Test

class VerifiedCallerTest {
    private val verifier =
        object : CookieVerifier {
            override suspend fun verify(rawCookieValue: String?) =
                WhoAmI(UserId("11111111-1111-1111-1111-111111111111"), Pseudonym.of("Alice")).takeIf { rawCookieValue == "alice" }

            override suspend fun verifyFresh(rawCookieValue: String?) = verify(rawCookieValue)

            override suspend fun verifyOrThrow(rawCookieValue: String?) =
                if (rawCookieValue == "no answer") throw IdentityUnavailableException() else verify(rawCookieValue)
        }

    @Test
    fun `a caller nobody can verify gets a 503, the others go on as who they are`() =
        testApplication {
            routing {
                route("/x") {
                    install(verifiedCaller(verifier))
                    get {
                        call.respondText(
                            call.attributes
                                .getOrNull(CALLER)
                                ?.displayName
                                ?.value ?: "anonymous",
                        )
                    }
                }
            }

            suspend fun answer(cookie: String?) =
                client.get("/x") { cookie?.let { cookie(CookieNames.SESSION, it) } }.let { it.status to it.bodyAsText() }
            assertThat(answer("no answer")).isEqualTo(HttpStatusCode.ServiceUnavailable to "")
            assertThat(answer("alice")).isEqualTo(HttpStatusCode.OK to "Alice")
            assertThat(answer("unknown")).isEqualTo(HttpStatusCode.OK to "anonymous")
            assertThat(answer(null)).isEqualTo(HttpStatusCode.OK to "anonymous")
        }
}
