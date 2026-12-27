package com.bliss.grid.api.routes

import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.HttpResponse

/** Reads a puzzle the way game-api does, so an unknown id is generated (ADR-0128 §3). */
suspend fun HttpClient.getPuzzleAsGame(
    pathAndQuery: String,
    block: HttpRequestBuilder.() -> Unit = {},
): HttpResponse =
    get("/v1/puzzles/$pathAndQuery") {
        header("X-Service-Token", System.getenv("WORD_VALIDATE_SERVICE_TOKEN"))
        block()
    }
