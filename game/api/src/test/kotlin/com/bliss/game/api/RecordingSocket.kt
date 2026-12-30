package com.bliss.game.api

import io.ktor.server.application.ApplicationCall
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.utils.io.InternalAPI
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.WebSocketExtension
import io.ktor.websocket.readReason
import io.ktor.websocket.readText
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.time.Duration

/** The network side of a connection, in memory, so that a test can run in virtual time. */
@OptIn(InternalAPI::class)
internal class RecordingSocket : DefaultWebSocketServerSession {
    private val frames = mutableListOf<JsonObject>()

    /** How long the next frame takes to go out. */
    var slow: Duration = Duration.ZERO

    var closed: CloseReason? = null
        private set

    /** What this connection has received since the last call. */
    fun received(): List<JsonObject> = frames.toList().also { frames.clear() }

    override suspend fun send(frame: Frame) {
        delay(slow.also { slow = Duration.ZERO })
        if (frame is Frame.Close) {
            closed = frame.readReason()
            return
        }
        frames += Json.parseToJsonElement((frame as Frame.Text).readText()).jsonObject
    }

    override val coroutineContext = Job()
    override val incoming = Channel<Frame>()
    override val outgoing = Channel<Frame>()
    override val closeReason: Deferred<CloseReason?> = CompletableDeferred()
    override val extensions: List<WebSocketExtension<*>> = emptyList()
    override var masking = false
    override var maxFrameSize = Long.MAX_VALUE
    override var pingIntervalMillis = 0L
    override var timeoutMillis = 0L
    override val call: ApplicationCall get() = error("no HTTP call behind this connection")

    override fun start(negotiatedExtensions: List<WebSocketExtension<*>>) = Unit

    override suspend fun flush() = Unit

    @Deprecated("Use cancel() instead.")
    override fun terminate() = Unit
}

internal val JsonObject.type: String get() = getValue("type").jsonPrimitive.content
