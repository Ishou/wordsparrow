package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.game.api.REST_JSON
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.dto.GroupDto
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.IdentityUnavailableException
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.FriendGroupRepository
import com.bliss.game.application.ports.GuestForgottenException
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryFriendGroupRepository
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import org.junit.jupiter.api.Test
import java.time.Instant

class GroupsRouteTest {
    private val anneId = "11111111-1111-1111-1111-111111111111"
    private val accounts =
        mapOf(
            "anne" to WhoAmI(UserId(anneId), Pseudonym("Anne")),
            "chloe" to WhoAmI(UserId("22222222-2222-2222-2222-222222222222"), Pseudonym("Chloé")),
            "max" to WhoAmI(UserId("33333333-3333-3333-3333-333333333333"), Pseudonym("Max")),
        )
    private val verifier =
        object : CookieVerifier {
            override suspend fun verify(rawCookieValue: String?): WhoAmI? =
                accounts[if (rawCookieValue == "signed out elsewhere") "anne" else rawCookieValue]

            override suspend fun verifyOrThrow(rawCookieValue: String?): WhoAmI? =
                if (rawCookieValue == "unreachable") throw IdentityUnavailableException() else verify(rawCookieValue)

            override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = accounts[rawCookieValue]

            override suspend fun verifyFreshOrThrow(rawCookieValue: String?): WhoAmI? =
                verifyOrThrow(rawCookieValue)?.let { verifyFresh(rawCookieValue) }
        }
    private val clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2027-01-02T10:00:00Z")
        }
    private val secretStore = InMemorySessionSecretRepository()
    private val bobSession = SessionId.unheld()

    private sealed interface Who

    private data class Cookie(
        val value: String,
    ) : Who

    private data class Session(
        val id: SessionId,
        val secret: String?,
    ) : Who

    private val anne = Cookie("anne")
    private val chloe = Cookie("chloe")
    private val bob = Session(bobSession, "b".repeat(64))

    private fun served(
        store: FriendGroupRepository = InMemoryFriendGroupRepository(),
        test: suspend ApplicationTestBuilder.() -> Unit,
    ) = testApplication {
        application {
            install(ContentNegotiation) { json(REST_JSON) }
            routing { groups(FriendGroupUseCases(store, clock), verifier, SessionSecrets(secretStore)) }
        }
        test()
    }

    private suspend fun ApplicationTestBuilder.ask(
        who: Who?,
        verb: String,
        path: String,
        body: String? = null,
    ): HttpResponse =
        client.request("/v1/$path") {
            method = HttpMethod.parse(verb)
            if (who is Cookie) header(HttpHeaders.Cookie, "${CookieNames.SESSION}=${who.value}")
            if (who is Session) {
                header("X-Session-Id", who.id.value)
                who.secret?.let { header("X-Session-Secret", it) }
            }
            if (body != null) {
                contentType(ContentType.Application.Json)
                setBody(body)
            }
        }

    private suspend fun ApplicationTestBuilder.created(): GroupDto =
        REST_JSON.decodeFromString(ask(anne, "POST", "groups", """{"name":" Les  cousins "}""").bodyAsText())

    private suspend fun ApplicationTestBuilder.join(
        who: Who,
        code: String,
    ) = ask(who, "POST", "groups/join", """{"code":"$code","pseudonym":"Bob"}""")

    private suspend fun ApplicationTestBuilder.only(who: Who): GroupDto =
        REST_JSON.decodeFromString<List<GroupDto>>(ask(who, "GET", "groups").bodyAsText()).single()

    private suspend fun HttpResponse.problem() = "${status.value} ${bodyAsText().substringAfter("errors/").substringBefore('"')}"

    @Test
    fun `an account creates a group and a guest joins it`() =
        served {
            val group = created()
            assertThat(group.name).isEqualTo("Les cousins")

            assertThat(ask(null, "POST", "groups/invitation", """{"code":"${group.code}"}""").bodyAsText())
                .isEqualTo("""{"name":"Les cousins","full":false}""")
            assertThat(join(bob, group.code).status.value).isEqualTo(200)

            assertThat(only(anne).members.map { it.pseudonym to it.creator }).isEqualTo(listOf("Anne" to true, "Bob" to false))
            assertThat(only(bob).yourMemberId).isEqualTo(only(anne).members.last().memberId)
        }

    @Test
    fun `no answer carries an account id or a session id`() =
        served {
            join(bob, created().code)
            ask(bob, "PUT", "small-daily/2027-01-02/finish", "{}")

            val seen = ask(bob, "GET", "groups").bodyAsText()

            assertThat(seen).contains("Anne")
            listOf(anneId, bobSession.value, "seenOn", "joinedAt").forEach { assertThat(seen).doesNotContain(it) }
        }

    @Test
    fun `a time shows once the reader has finished too`() =
        served {
            join(bob, created().code)
            assertThat(ask(anne, "PUT", "small-daily/2027-01-02/finish", """{"seconds":312}""").status.value).isEqualTo(204)

            val before = ask(bob, "GET", "groups").bodyAsText()
            assertThat(before).doesNotContain("seconds")
            assertThat(only(bob).days.map { it.date to it.finished.size }).isEqualTo(listOf("2027-01-02" to 1, "2027-01-01" to 0))

            ask(bob, "PUT", "small-daily/2027-01-02/finish", "{}")
            assertThat(
                only(bob)
                    .days
                    .first()
                    .finished
                    .map { it.seconds },
            ).isEqualTo(listOf(312, null))
            assertThat(only(anne).let { it.minisFinished to it.daysInARow }).isEqualTo(2 to 1)
        }

    @Test
    fun `a guest needs the id and the secret of their session`() =
        served {
            val group = created()
            join(bob, group.code)

            assertThat(ask(Session(bobSession, null), "GET", "groups").problem()).isEqualTo("401 auth-required")
            assertThat(ask(Session(bobSession, "c".repeat(64)), "GET", "groups").problem()).isEqualTo("403 session-secret-mismatch")
            assertThat(ask(Session(SessionId.ANON, "c".repeat(64)), "GET", "groups").problem()).isEqualTo("403 session-secret-mismatch")
            assertThat(ask(null, "GET", "groups").problem()).isEqualTo("401 auth-required")
            assertThat(ask(bob, "POST", "groups", """{"name":"Nous"}""").problem()).isEqualTo("401 auth-required")
            assertThat(ask(Cookie("unreachable"), "GET", "groups").problem()).isEqualTo("503 identity-unavailable")
        }

    @Test
    fun `creating and joining take an account that is still signed in`() =
        served {
            val code = created().code
            val closed = Cookie("signed out elsewhere")

            assertThat(ask(closed, "POST", "groups", """{"name":"Nous"}""").problem()).isEqualTo("401 auth-required")
            assertThat(join(closed, code).problem()).isEqualTo("401 auth-required")
            assertThat(join(Cookie("unreachable"), code).problem()).isEqualTo("503 identity-unavailable")
            assertThat(only(anne).members.size).isEqualTo(1)
        }

    @Test
    fun `a guest whose secret is cleaned up as they join still joins`() {
        val store = InMemoryFriendGroupRepository()
        var cleanups = 1
        val cleaned =
            object : FriendGroupRepository by store {
                override suspend fun mutate(
                    id: GroupId,
                    edit: (FriendGroup) -> FriendGroup?,
                ): FriendGroup? {
                    if (cleanups-- > 0) secretStore.forget(bobSession)
                    if (!secretStore.knows(bobSession)) throw GuestForgottenException()
                    return store.mutate(id, edit)
                }
            }
        served(cleaned) { assertThat(join(bob, created().code).status.value).isEqualTo(200) }
    }

    @Test
    fun `a fault of the server is not said to be the caller's`() {
        val broken =
            object : FriendGroupRepository by InMemoryFriendGroupRepository() {
                override suspend fun findByPlayer(player: GroupPlayer) = throw IllegalArgumentException("unreadable group")
            }
        served(broken) { assertThat(ask(anne, "GET", "groups").status.value).isEqualTo(500) }
    }

    @Test
    fun `nothing is remembered of a guest who reads, finishes or mistypes a code`() =
        served {
            assertThat(ask(bob, "GET", "groups").bodyAsText()).isEqualTo("[]")
            assertThat(ask(bob, "PUT", "small-daily/2027-01-02/finish", "{}").status.value).isEqualTo(204)
            assertThat(join(bob, "K7MPQ2XRTH").problem()).isEqualTo("404 group-not-found")

            assertThat(secretStore.find(bobSession)).isNull()
        }

    @Test
    fun `leaving is for oneself, removing for the creator`() =
        served {
            val group = created()
            join(chloe, group.code)
            val members = "groups/${group.groupId}/members"
            val chloeId = only(chloe).yourMemberId

            assertThat(ask(Cookie("max"), "DELETE", "$members/$chloeId").problem()).isEqualTo("404 group-not-found")
            assertThat(ask(chloe, "DELETE", "$members/${group.yourMemberId}").problem()).isEqualTo("403 group-forbidden")
            assertThat(ask(anne, "DELETE", "$members/$chloeId").status.value).isEqualTo(204)
            assertThat(join(chloe, group.code).problem()).isEqualTo("404 group-not-found")
            assertThat(ask(anne, "DELETE", "$members/${group.yourMemberId}").status.value).isEqualTo(204)
            assertThat(ask(anne, "GET", "groups").bodyAsText()).isEqualTo("[]")
        }

    @Test
    fun `a stranger, a member and the creator may not do the same`() =
        served {
            val group = created()
            join(chloe, group.code)
            val path = "groups/${group.groupId}"
            val stranger = Cookie("max")

            assertThat(ask(stranger, "POST", "$path/code").problem()).isEqualTo("404 group-not-found")
            assertThat(ask(chloe, "POST", "$path/code").problem()).isEqualTo("403 group-forbidden")
            assertThat(ask(chloe, "PATCH", path, """{"name":"X"}""").problem()).isEqualTo("403 group-forbidden")
            assertThat(ask(chloe, "DELETE", "$path/members/${group.yourMemberId}").problem()).isEqualTo("403 group-forbidden")
            assertThat(ask(anne, "POST", "$path/code").status.value).isEqualTo(204)
            assertThat(ask(stranger, "PATCH", path, """{"name":"X"}""").problem()).isEqualTo("404 group-not-found")
            assertThat(ask(anne, "PATCH", path, """{"name":"Groupe"}""").status.value).isEqualTo(204)
            assertThat(only(chloe).name).isEqualTo("Groupe")
        }

    @Test
    fun `what cannot be read is refused without being quoted`() =
        served {
            val code = created().code
            val refused =
                listOf(
                    ask(anne, "POST", "groups", """{"name":"\u200B"}"""),
                    ask(anne, "POST", "groups", "{"),
                    ask(anne, "PATCH", "groups/secret", """{"name":"Nous"}"""),
                    ask(bob, "POST", "groups/join", """{"code":"$code"}"""),
                    ask(bob, "POST", "groups/join", """{"code":"secret","pseudonym":"Bob"}"""),
                    ask(anne, "PUT", "small-daily/2027-02-30/finish", "{}"),
                    ask(anne, "PUT", "small-daily/2027-01-02/finish", """{"seconds":0}"""),
                )

            refused.forEach { assertThat(it.problem()).isEqualTo("400 invalid-group-request") }
            assertThat(ask(anne, "PUT", "small-daily/2026-12-31/finish", "{}").problem()).isEqualTo("400 small-daily-closed")
        }
}
