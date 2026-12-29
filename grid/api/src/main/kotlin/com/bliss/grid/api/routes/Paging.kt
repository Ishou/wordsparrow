package com.bliss.grid.api.routes

import com.bliss.grid.application.puzzle.PagePosition
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import java.time.DateTimeException
import java.time.Instant
import java.util.Base64

internal const val MAX_PAGE: Int = 100
private const val INVALID_QUERY_PARAMETER_TYPE: String = "https://bliss.example/errors/invalid-query-parameter"

/** One cursor-paged read (ADR-0003 §6). */
internal class PageRequest(
    val limit: Int,
    val after: PagePosition?,
) {
    /** Asks [read] for one row more than the page, which tells whether another page follows. */
    fun <T> page(
        positionOf: (T) -> PagePosition,
        read: (limit: Int, after: PagePosition?) -> List<T>,
    ): Page<T> {
        val rows = read(limit + 1, after)
        val items = rows.take(limit)
        val next = if (rows.size > limit) JsonPrimitive(encode(positionOf(items.last()))) else JsonNull
        return Page(items, next)
    }
}

internal class Page<T>(
    val items: List<T>,
    /** Always on the wire, so null is a value here and not an absent field. */
    val nextCursor: JsonElement,
)

internal suspend fun ApplicationCall.pageRequestOrProblem(): PageRequest? {
    val rawLimit = request.queryParameters["limit"]
    val rawCursor = request.queryParameters["cursor"]
    val limit = if (rawLimit == null) MAX_PAGE else rawLimit.toIntOrNull()?.takeIf { it in 1..MAX_PAGE }
    val after = rawCursor?.let(::decode)
    if (limit != null && (rawCursor == null || after != null)) return PageRequest(limit, after)
    respondProblem(
        status = HttpStatusCode.BadRequest,
        title = "Paramètre invalide",
        type = INVALID_QUERY_PARAMETER_TYPE,
        detail = "limit va de 1 à $MAX_PAGE et cursor doit venir d'une réponse précédente.",
    )
    return null
}

private fun encode(position: PagePosition): String =
    Base64.getUrlEncoder().withoutPadding().encodeToString("${position.at}|${position.id}".toByteArray())

private fun decode(cursor: String): PagePosition? =
    try {
        val (at, id) = String(Base64.getUrlDecoder().decode(cursor)).split('|', limit = 2)
        parseUuid(id)?.let { PagePosition(Instant.parse(at), it) }
    } catch (_: IllegalArgumentException) {
        null
    } catch (_: DateTimeException) {
        null
    } catch (_: IndexOutOfBoundsException) {
        null
    }
