package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.isEqualTo
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import io.ktor.websocket.send
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Test

class WebSocketMessageSizeTest {
    @Test
    fun `an ordinary message is received whole`() =
        testApplication {
            application {
                installWebSockets()
                routing { webSocket("/ws") { for (frame in incoming) send("${(frame as Frame.Text).readText().length}") } }
            }
            createClient { install(WebSockets) }.webSocket("/ws") {
                send("a".repeat(4_096))
                val reply = withTimeout(5_000) { incoming.receive() }
                assertThat((reply as Frame.Text).readText()).isEqualTo("4096")
            }
        }

    @Test
    fun `a message beyond the limit closes the socket`() =
        testApplication {
            application {
                installWebSockets()
                routing { webSocket("/ws") { for (frame in incoming) send("received") } }
            }
            createClient { install(WebSockets) }.webSocket("/ws") {
                send("a".repeat(64 * 1024 + 1))
                // Ktor may cut the connection before its close frame, which carries the reason, gets out.
                val received = withTimeout(5_000) { incoming.receiveCatching() }
                assertThat(received.isClosed).isEqualTo(true)
            }
        }
}
