package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.spi.ThrowableProxyUtil
import ch.qos.logback.core.read.ListAppender
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleUseCase
import com.bliss.grid.application.puzzle.GenerationSlots
import com.bliss.grid.domain.authoring.AuthorEntries
import com.bliss.grid.domain.authoring.AuthorEntriesError
import com.bliss.grid.domain.authoring.AuthorEntryProblem
import com.bliss.grid.domain.authoring.AuthorGridResult
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.infrastructure.persistence.InMemoryAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintWriteCoordinator
import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.request.cookie
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.install
import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.io.File
import java.util.UUID
import java.util.concurrent.CountDownLatch
import kotlin.time.Duration.Companion.milliseconds

/** Wire-path tests for building a grid from a player's own words (ADR-0132). */
class CreateAuthoredPuzzleRouteTest {
    private val userId = UUID.randomUUID()
    private val subscriber = WhoAmI(userId, "Camille", setOf("grilles:generate"))
    private val authored = InMemoryAuthoredPuzzleRepository()

    private fun Application.mount(
        who: WhoAmI?,
        fresh: WhoAmI? = who,
        slots: GenerationSlots = GenerationSlots(),
        generate: (AuthorEntries) -> AuthorGridResult,
    ) {
        install(ContentNegotiation) { json(Json { explicitNulls = false }) }
        val create =
            CreateAuthoredPuzzleUseCase(generate, authored, InMemoryHintWriteCoordinator(), slots, newId = UUID::randomUUID)
        routing { authoredPuzzles(create, authored, FakeCookieVerifier(who, fresh)) }
    }

    private suspend fun HttpClient.create(
        body: String = VALID,
        url: String = "/v1/puzzles/authored",
    ) = post(url) {
        cookie("__Secure-ws_session", "c")
        header(HttpHeaders.ContentType, "application/json")
        setBody(body)
    }

    private fun answer(
        who: WhoAmI? = subscriber,
        body: String = VALID,
        fresh: WhoAmI? = who,
        slots: GenerationSlots = GenerationSlots(),
        generate: (AuthorEntries) -> AuthorGridResult = { built },
    ): Pair<HttpStatusCode, String> {
        var answer = HttpStatusCode.NotImplemented to ""
        testApplication {
            application { mount(who, fresh, slots, generate) }
            answer = client.create(body).let { it.status to it.bodyAsText() }
        }
        return answer
    }

    @Test
    fun `a subscriber gets the grid with their name`() {
        val (status, body) = answer()

        assertThat(status).isEqualTo(HttpStatusCode.Created)
        assertThat(body).contains(""""authored":{"authorName":"Camille","authorClueIds":[]}""")
        assertThat(
            authored
                .listByOwner(userId, 10)
                .single()
                .entries
                .map { it.word },
        ).isEqualTo(listOf("Zéphyr", "Noël", "Belle-mère"))
    }

    @Test
    fun `creating needs a session and the capability`() {
        assertThat(answer(who = null).first).isEqualTo(HttpStatusCode.Unauthorized)
        assertThat(answer(who = subscriber.copy(capabilities = setOf("hint"))).first).isEqualTo(HttpStatusCode.Forbidden)
        assertThat(authored.listByOwner(userId, 10)).isEmpty()
    }

    @Test
    fun `nothing is stored when the session ended, or changed hands, during the search`() {
        for (now in listOf(null, subscriber.copy(userId = UUID.randomUUID()))) {
            val (status, body) = answer(fresh = now)

            assertThat(status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(body).contains("auth-required")
        }
        assertThat(authored.listByOwner(userId, 10)).isEmpty()
    }

    @Test
    fun `an unreadable body is refused without quoting it`() {
        for (unreadable in listOf("""{"entries":[{"word":"Secret"}]}""", "Secret", "null", "")) {
            val (status, body) = answer(body = unreadable)

            assertThat(status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(body).contains("invalid-request-body")
            assertThat(body).doesNotContain("Secret")
        }
    }

    @Test
    fun `a repeated word or clue names itself, then the entry that came first`() {
        val entries = listOf("Noël" to "Fête", "Or" to "Métal", "Ile" to "Terre", "Noel" to "Hiver", "Ami" to "métal")
        val (status, body) =
            answer(body = entries.joinToString(",", """{"entries":[""", "]}") { (word, clue) -> """{"word":"$word","clue":"$clue"}""" })

        assertThat(status).isEqualTo(HttpStatusCode.BadRequest)
        assertThat(body).contains("""{"reason":"duplicate_word","entryIndex":3,"firstEntryIndex":0}""")
        assertThat(body).contains("""{"reason":"duplicate_clue","entryIndex":4,"firstEntryIndex":1}""")
    }

    @Test
    fun `every broken rule is named by the index of its entry`() {
        val (status, body) = answer(body = """{"entries":[{"word":"Ete2","clue":"Saison"},{"word":"Noel","clue":"saison"}]}""")

        assertThat(status).isEqualTo(HttpStatusCode.BadRequest)
        assertThat(body).contains("invalid-authored-entries")
        assertThat(body).contains(""""errors":[{"reason":"too_few_entries"},{"reason":"word_has_digit","entryIndex":0}""")
    }

    @Test
    fun `words that do not fit are named by index`() {
        val (status, body) = answer { AuthorGridResult.DoesNotFit(listOf(it.entries[1])) }

        assertThat(status).isEqualTo(HttpStatusCode.UnprocessableEntity)
        assertThat(body).contains("authored-words-do-not-fit")
        assertThat(body).contains(""""leftOutEntryIndexes":[1]""")
    }

    @Test
    fun `past the daily quota the answer is a 429 of its own`() {
        repeat(CreateAuthoredPuzzleUseCase.DAILY_QUOTA) { answer() }
        val (status, body) = answer()

        assertThat(status).isEqualTo(HttpStatusCode.TooManyRequests)
        assertThat(body).contains("authored-daily-quota-reached")
    }

    private fun slotsHeldBy(account: UUID) =
        GenerationSlots(atOnce = 1, maxWait = 1.milliseconds).also {
            CoroutineScope(Dispatchers.Unconfined).launch { it.withSlot(account, refused = {}) { awaitCancellation() } }
        }

    private fun everyRefusal(): List<Pair<HttpStatusCode, String>> =
        listOf(
            answer(who = null),
            answer(who = subscriber.copy(capabilities = emptySet())),
            answer(fresh = null),
            answer(body = VALID.dropLast(1)),
            answer(body = VALID.replace("Noël", "Zéphyr").replace("Fête", "Brise")),
            answer(body = VALID.replace("Reine", "Reine".repeat(50))),
            answer { AuthorGridResult.DoesNotFit(it.entries) },
            answer(slots = slotsHeldBy(userId)),
            answer(slots = slotsHeldBy(UUID.randomUUID())),
            List(CreateAuthoredPuzzleUseCase.DAILY_QUOTA + 1) { answer() }.last(),
        )

    @Test
    fun `the refusals are those of the contract, and no other`() {
        val contract = File("openapi.yaml").readText().substringAfter("operationId: createAuthoredPuzzle").substringBefore("operationId:")
        val type = Regex("https://bliss.example/errors/[a-z-]+")
        val documented =
            contract.split(Regex("\n {8}(?=')")).flatMap { answer ->
                type.findAll(answer).map { "${answer.substring(1, 4)} ${it.value}" }
            }

        assertThat(everyRefusal().map { (status, body) -> "${status.value} ${type.find(body)?.value}" }.toSet())
            .isEqualTo(documented.toSet())
    }

    @Test
    fun `no log line and no refusal carries a word or a clue`() {
        val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
        val ours = LoggerFactory.getLogger("com.bliss.grid") as Logger
        val lines = ListAppender<ILoggingEvent>().apply { start() }
        root.addAppender(lines)
        ours.level = Level.ALL
        val refusals =
            try {
                everyRefusal().filter { (status, _) -> status != HttpStatusCode.Created }.joinToString("\n") { (_, body) -> body }
            } finally {
                ours.level = null
                root.detachAppender(lines)
            }

        val logged =
            lines.list.joinToString("\n") {
                "${it.formattedMessage} ${it.argumentArray?.toList()} ${it.mdcPropertyMap} ${ThrowableProxyUtil.asString(
                    it.throwableProxy,
                )}"
            }
        assertThat(logged).contains("event=authored_puzzle_created")
        assertThat(logged).contains("event=authored_puzzle_does_not_fit")
        val written = listOf("Zéphyr", "ZEPHYR", "Noël", "NOEL", "Belle-mère", "BELLEMERE", "Brise", "Fête", "Reine")
        assertThat(written.filter { logged.contains(it, ignoreCase = true) }).isEmpty()
        assertThat(written.filter { refusals.contains(it, ignoreCase = true) }).isEmpty()
    }

    @Test
    fun `the reasons on the wire are those of the contract`() {
        val reasons = AuthorEntryProblem.entries.map { AuthorEntriesError.InvalidEntry(0, it).toDto().reason }

        assertThat(reasons.toSet()).isEqualTo(
            setOf(
                "word_has_digit",
                "word_has_unsupported_character",
                "word_too_short",
                "word_too_long",
                "clue_blank",
                "clue_too_long",
                "clue_has_unsupported_character",
            ),
        )
    }

    @Test
    fun `a grid is kept when its author leaves before the answer`() =
        runBlocking {
            val searching = CountDownLatch(1)
            val authorLeft = CountDownLatch(1)
            val server =
                embeddedServer(Netty, port = 0, host = "127.0.0.1") {
                    mount(subscriber) {
                        searching.countDown()
                        authorLeft.await()
                        built
                    }
                }.start()
            try {
                val port =
                    server.engine
                        .resolvedConnectors()
                        .first()
                        .port
                val client = HttpClient(CIO)
                val request =
                    launch(Dispatchers.IO) { client.create(url = "http://127.0.0.1:$port/v1/puzzles/authored") }
                withContext(Dispatchers.IO) { searching.await() }
                request.cancelAndJoin()
                client.close()
                delay(200)
                authorLeft.countDown()

                withTimeout(5_000) { while (authored.listByOwner(userId, 10).isEmpty()) delay(20) }
                assertThat(authored.listByOwner(userId, 10)).hasSize(1)
            } finally {
                server.stop(0, 0)
            }
        }

    private companion object {
        val built = AuthorGridResult.Built(Grid.fromPlacements(10, 10, emptyList()))
        const val VALID =
            """{"entries":[{"word":"Zéphyr","clue":"Brise"},{"word":"Noël","clue":"Fête"},{"word":"Belle-mère","clue":"Reine"}]}"""
    }
}
