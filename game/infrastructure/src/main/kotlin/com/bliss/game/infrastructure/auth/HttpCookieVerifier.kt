package com.bliss.game.infrastructure.auth

import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.IdentityUnavailableException
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.UserId
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.HttpResponse
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

@Serializable
private data class WhoAmIResponse(
    val userId: String,
    val displayName: String,
    val capabilities: List<String> = emptyList(),
)

/** Calls identity-api whoami; caches 200 (authed) and 401 (anon) for [cacheTtl]; fails closed on 5xx/transport/parse errors. */
class HttpCookieVerifier(
    private val http: HttpClient,
    private val identityApiBaseUrl: String,
    private val cacheTtl: Duration = Duration.ofSeconds(30),
    private val now: () -> Instant = Instant::now,
    private val json: Json = Json { ignoreUnknownKeys = true },
) : CookieVerifier {
    private data class Entry(
        val value: WhoAmI?,
        val expiresAt: Instant,
    )

    private val cache = ConcurrentHashMap<String, Entry>()
    private val log = LoggerFactory.getLogger(HttpCookieVerifier::class.java)

    override suspend fun verify(rawCookieValue: String?): WhoAmI? =
        cookieIn(rawCookieValue)
            ?.let {
                cached(it) ?: ask(it, fresh = false)
            }?.value

    override suspend fun verifyOrThrow(rawCookieValue: String?): WhoAmI? {
        val cookie = cookieIn(rawCookieValue) ?: return null
        return (cached(cookie) ?: ask(cookie, fresh = false) ?: throw IdentityUnavailableException()).value
    }

    override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = cookieIn(rawCookieValue)?.let { ask(it, fresh = true) }?.value

    override suspend fun verifyFreshOrThrow(rawCookieValue: String?): WhoAmI? =
        cookieIn(rawCookieValue)?.let { ask(it, fresh = true) ?: throw IdentityUnavailableException() }?.value

    override fun forget(userId: UserId) {
        cache.values.removeIf { it.value?.userId == userId }
    }

    private fun cookieIn(raw: String?) = raw?.takeIf { it.isNotBlank() }

    private fun cached(cookie: String): Entry? = cache[cookie]?.takeIf { it.expiresAt.isAfter(now()) }

    /** Null when identity-api gave no answer that can be read. */
    private suspend fun ask(
        cookie: String,
        fresh: Boolean,
    ): Entry? {
        val current = now()
        return whoamiCall(cookie, fresh)?.let { interpret(cookie, current, it, fresh) }
    }

    private suspend fun whoamiCall(
        cookie: String,
        fresh: Boolean,
    ): HttpResponse? =
        try {
            http.get("$identityApiBaseUrl/v1/auth/whoami") {
                header("Cookie", "__Secure-ws_session=$cookie")
            }
        } catch (cause: Throwable) {
            if (fresh) {
                log.warn("identity-api whoami unreachable (verifyFresh); failing closed cause={}", cause.javaClass.name)
            } else {
                log.warn("identity-api whoami unreachable; failing closed cause={}", cause.javaClass.name)
            }
            null
        }

    private suspend fun interpret(
        cookie: String,
        current: Instant,
        response: HttpResponse,
        fresh: Boolean,
    ): Entry? =
        try {
            when (response.status) {
                HttpStatusCode.OK -> {
                    val body = response.body<String>()
                    val parsed = json.decodeFromString(WhoAmIResponse.serializer(), body)
                    // Absent capabilities => empty set; the host gate only denies, so a parse gap never escalates (ADR-0083, ADR-0079 §6).
                    val result = WhoAmI(UserId(parsed.userId), Pseudonym.of(parsed.displayName), parsed.capabilities.toSet())
                    Entry(result, current.plus(cacheTtl)).also { cache[cookie] = it }
                }
                HttpStatusCode.Unauthorized -> Entry(null, current.plus(cacheTtl)).also { cache[cookie] = it }
                else -> {
                    if (fresh) {
                        log.warn(
                            "identity-api whoami returned {} (verifyFresh); failing closed",
                            response.status.value,
                        )
                    } else {
                        log.warn("identity-api whoami returned {}; failing closed", response.status.value)
                    }
                    null
                }
            }
        } catch (cause: Throwable) {
            if (fresh) {
                log.warn("identity-api whoami response unparseable (verifyFresh); failing closed cause={}", cause.javaClass.name)
            } else {
                log.warn("identity-api whoami response unreadable/unparseable; failing closed cause={}", cause.javaClass.name)
            }
            null
        }
}
