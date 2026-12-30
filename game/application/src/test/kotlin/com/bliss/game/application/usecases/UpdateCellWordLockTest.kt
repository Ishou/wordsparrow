package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotNull
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.domain.BlockCell
import com.bliss.game.domain.GameClue
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.domain.signedIn
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Word-level auto-validation behavior on top of [UpdateCellUseCase]. The
 * use case must lock words whose last letter is a correct fill, ignore
 * subsequent writes to locked cells, and emit a single [LobbyEvent.WordLocked]
 * carrying the union of newly-locked positions.
 */
class UpdateCellWordLockTest {
    // Across "PAS" at (0,1)-(0,3); down "SEL" at (0,3)-(2,3). Cells (0,3) is
    // the crossing — its letter 'S' belongs to both words.
    private val across01 = Position(0, 1)
    private val across02 = Position(0, 2)
    private val cross03 = Position(0, 3)
    private val down13 = Position(1, 3)
    private val down23 = Position(2, 3)

    private val acrossClueId = UUID.fromString("0190e3c0-0000-7000-8000-00000000a001")
    private val downClueId = UUID.fromString("0190e3c0-0000-7000-8000-00000000d001")

    private val puzzle =
        GamePuzzle(
            id = UUID.fromString("0190e3c0-0000-7000-8000-000000000001"),
            title = "Word-lock fixture",
            language = "fr",
            width = 5,
            height = 5,
            cells =
                listOf(
                    BlockCell(Position(0, 0)),
                    LetterCell(across01, Letter('P')),
                    LetterCell(across02, Letter('A')),
                    LetterCell(cross03, Letter('S')),
                    LetterCell(down13, Letter('E')),
                    LetterCell(down23, Letter('L')),
                ),
            clues =
                listOf(
                    GameClue(acrossClueId, GameClueDirection.ACROSS, across01, 3, "PAS"),
                    GameClue(downClueId, GameClueDirection.DOWN, cross03, 3, "SEL"),
                ),
            createdAt = Instant.parse("2026-01-01T00:00:00Z"),
        )

    private fun harness(): Harness = Harness(puzzle)

    @Test
    fun `filling the last correct letter of a word emits WordLocked with that word's positions`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            val solved = h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            // CellUpdated then WordLocked, and no WordRejected on a correct completion.
            assertThat(solved.events).hasSize(2)
            assertThat(solved.events[0]).isInstanceOf(LobbyEvent.CellUpdated::class)
            val locked = solved.events[1] as LobbyEvent.WordLocked
            assertThat(locked.positions).containsExactlyInAnyOrder(across01, across02, cross03)
            assertThat(locked.lockedBy).isEqualTo(PlayerId(sessionA.value))
            assertThat(
                solved.value.game
                    ?.lockedPositions
                    ?.keys,
            ).isEqualTo(locked.positions)
            assertThat(
                solved.value.game
                    ?.lockedPositions
                    ?.values
                    ?.toSet(),
            ).isEqualTo(setOf(PlayerId(sessionA.value)))
            assertThat(solved.events.filterIsInstance<LobbyEvent.WordRejected>()).isEmpty()
        }

    @Test
    fun `filling an incorrect last letter emits CellUpdated and WordRejected for that word`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            val wrong = h.write(lobby.id, sessionA, cross03, Letter('Z')).requireSuccess()

            // CellUpdated then WordRejected (ADR-0085); nothing locks.
            assertThat(wrong.events).hasSize(2)
            assertThat(wrong.events[0]).isInstanceOf(LobbyEvent.CellUpdated::class)
            val rejected = wrong.events[1] as LobbyEvent.WordRejected
            assertThat(rejected.positions).containsExactlyInAnyOrder(across01, across02, cross03)
            assertThat(wrong.events.filterIsInstance<LobbyEvent.WordLocked>()).isEmpty()
            assertThat(wrong.value.game?.lockedPositions ?: emptyMap()).isEmpty()
        }

    @Test
    fun `writes to a locked position are silent no-ops`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()
            val before = h.repo.findById(lobby.id)!!

            // Across word is now locked. Try to overwrite across01.
            val noop = h.write(lobby.id, sessionA, across01, Letter('Z')).requireSuccess()
            assertThat(noop.events).isEmpty()
            assertThat(
                noop.value.game
                    ?.entries
                    ?.get(across01)
                    ?.letter,
            ).isEqualTo(Letter('P'))
            assertThat(noop.value.lastActivityAt).isEqualTo(before.lastActivityAt)
        }

    @Test
    fun `crossing fill locks both intersecting words in a single event`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            // Pre-fill the non-crossing letters of both words.
            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, down13, Letter('E')).requireSuccess()
            h.write(lobby.id, sessionA, down23, Letter('L')).requireSuccess()

            // Filling the crossing closes both words at once.
            val out = h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            // CellUpdated + a single WordLocked carrying the union.
            val lockedEvents = out.events.filterIsInstance<LobbyEvent.WordLocked>()
            assertThat(lockedEvents).hasSize(1)
            val locked = lockedEvents[0]
            assertThat(locked.positions).containsExactlyInAnyOrder(
                across01,
                across02,
                cross03,
                down13,
                down23,
            )
        }

    // The v1 wire (grid/api/openapi.yaml LetterCell) deliberately strips
    // the canonical letter — solutions are server-private. So in
    // production HttpPuzzleProvider yields a GamePuzzle whose every
    // LetterCell.answer is null, even though the underlying grid does
    // know the answer. UpdateCellUseCase used to read `cell.answer`
    // directly; against this realistic puzzle it could never lock a
    // word, no matter what the player typed. That is the production
    // bug the user kept seeing in `make dev`: words filled, never
    // locked. Lock decisions must therefore be delegated to a
    // collaborator that asks grid (the only owner of the answers)
    // whether each candidate word is correct.
    @Test
    fun `wordLocked must still fire when the puzzle ships with no answers (v1 wire reality)`() =
        runTest {
            val puzzleWithoutAnswers =
                GamePuzzle(
                    id = UUID.fromString("0190e3c0-0000-7000-8000-000000000002"),
                    title = "Realistic v1 puzzle",
                    language = "fr",
                    width = 5,
                    height = 5,
                    cells =
                        listOf(
                            BlockCell(Position(0, 0)),
                            LetterCell(across01, answer = null),
                            LetterCell(across02, answer = null),
                            LetterCell(cross03, answer = null),
                            LetterCell(down13, answer = null),
                            LetterCell(down23, answer = null),
                        ),
                    clues =
                        listOf(
                            GameClue(acrossClueId, GameClueDirection.ACROSS, across01, 3, "PAS"),
                            GameClue(downClueId, GameClueDirection.DOWN, cross03, 3, "SEL"),
                        ),
                    createdAt = Instant.parse("2026-01-01T00:00:00Z"),
                )
            // Answers live with the grid (the only authority) — game-api
            // resolves them via the WordValidator port at runtime.
            val gridAnswers =
                mapOf(
                    across01 to Letter('P'),
                    across02 to Letter('A'),
                    cross03 to Letter('S'),
                    down13 to Letter('E'),
                    down23 to Letter('L'),
                )
            val h = Harness(puzzleWithoutAnswers, answers = gridAnswers)
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            val solved = h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            // Reproduces the user's "words never go valid" symptom: before the
            // WordValidator port the use case read `cell.answer`, found null
            // everywhere, and never locked anything. With the validator in
            // place, the grid-supplied answers drive the lock decision.
            val locked = solved.events.filterIsInstance<LobbyEvent.WordLocked>()
            assertThat(locked).hasSize(1)
            assertThat(locked[0].positions).containsExactlyInAnyOrder(across01, across02, cross03)
        }

    @Test
    fun `completing a word that crosses an already-locked word still locks the new word`() =
        runTest {
            // The fixture's two words share `cross03`. Lock the across word
            // first, then fill the rest of the down word. The shared cell
            // is part of a locked word but the down word as a whole is not
            // — `candidateWordsToCheck` was incorrectly skipping any word
            // that touched a locked cell, so subsequent perpendicular
            // words never validated. This is the user-reported "validation
            // does not happen when crossing an already validated word".
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            // Lock the across word first.
            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            // Now type the rest of the down word (cross03 already correctly
            // filled and locked). Fill from the second cell to the last.
            h.write(lobby.id, sessionA, down13, Letter('E')).requireSuccess()
            val out = h.write(lobby.id, sessionA, down23, Letter('L')).requireSuccess()

            // The down word's cells (excluding the already-locked crossing)
            // must lock too.
            val locks = out.events.filterIsInstance<LobbyEvent.WordLocked>()
            assertThat(locks).hasSize(1)
            assertThat(locks[0].positions).containsExactlyInAnyOrder(down13, down23)
        }

    @Test
    fun `rejecting a word that crosses an already-locked word excludes the locked cell`() =
        runTest {
            // Lock the across word first, then get the down word wrong. The
            // shared cell (cross03) is already locked-correct client-side;
            // WordRejected must not tell peers to shake it too.
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            h.write(lobby.id, sessionA, down13, Letter('Z')).requireSuccess()
            val out = h.write(lobby.id, sessionA, down23, Letter('Z')).requireSuccess()

            val rejected = out.events.filterIsInstance<LobbyEvent.WordRejected>()
            assertThat(rejected).hasSize(1)
            assertThat(rejected[0].positions).containsExactlyInAnyOrder(down13, down23)
        }

    @Test
    fun `a word is credited to whoever its player has become while it was checked`() =
        runTest {
            val guest = PlayerId.of(null, sessionB)
            val account = UserId("33333333-3333-3333-3333-333333333333")
            val changes =
                listOf<Pair<(Lobby) -> Lobby, PlayerId>>(
                    { lobby: Lobby -> lobby.copy(players = lobby.players - guest) } to guest,
                    { lobby: Lobby -> lobby.signedIn(sessionB, account, bob)!! } to PlayerId.of(account, sessionB),
                    { lobby: Lobby ->
                        val nobodys = lobby.game!!.entries.mapValues { it.value.copy(sessionId = SessionId.ANON) }
                        lobby.copy(players = lobby.players - guest, game = lobby.game!!.copy(entries = nobodys))
                    } to PlayerId.ANON,
                )
            for (rechecked in listOf(false, true)) {
                for ((change, finder) in changes) {
                    val h = harness()
                    val lobby = h.create(sessionA, alice).value
                    h.join(lobby.id, sessionB, bob).requireSuccess()
                    h.start(lobby.id, sessionA).requireSuccess()
                    h.write(lobby.id, sessionB, across01, Letter('P')).requireSuccess()
                    h.write(lobby.id, sessionB, across02, Letter('A')).requireSuccess()
                    if (rechecked) {
                        h.wordValidator.failingPositions = setOf(cross03)
                        h.write(lobby.id, sessionB, cross03, Letter('S')).requireSuccess()
                        h.wordValidator.failingPositions = emptySet()
                    }
                    h.wordValidator.meanwhile = { h.repo.mutate(lobby.id) { if (guest in it.players) change(it) else it } }

                    if (rechecked) h.update.recheck(lobby.id) else h.write(lobby.id, sessionB, cross03, Letter('S'))

                    assertThat(
                        h.repo
                            .findById(lobby.id)!!
                            .game!!
                            .lockedPositions.values
                            .toSet(),
                    ).isEqualTo(setOf(finder))
                }
            }
        }

    @Test
    fun `a validator failure on one candidate word does not block locking of the other`() =
        runTest {
            // Down word's isWordCorrect call throws; across word's still succeeds.
            val h = Harness(puzzle, failingPositions = setOf(down13, down23))
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, down13, Letter('E')).requireSuccess()
            h.write(lobby.id, sessionA, down23, Letter('L')).requireSuccess()

            val out = h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            // Down word is skipped on the thrown exception; across word still locks.
            val locked = out.events.filterIsInstance<LobbyEvent.WordLocked>()
            assertThat(locked).hasSize(1)
            assertThat(locked[0].positions).containsExactlyInAnyOrder(across01, across02, cross03)
        }

    @Test
    fun `WordLocked is emitted alongside GameSolved on the final winning fill`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, down13, Letter('E')).requireSuccess()
            h.write(lobby.id, sessionA, down23, Letter('L')).requireSuccess()

            val out = h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            // CellUpdated then WordLocked then GameSolved (order: writes, locks, solve).
            val types = out.events.map { it::class.simpleName }
            assertThat(types).isEqualTo(listOf("CellUpdated", "WordLocked", "GameSolved"))
        }

    @Test
    fun `crossing lock keeps the first finder's owner on the shared cell (first-writer-wins)`() =
        runTest {
            // Player A locks the across word (owns the shared cross03); player B
            // then completes the crossing down word. B's WordLocked carries only
            // the NEW cells, and cross03 keeps A's ownership in the snapshot.
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            h.join(lobby.id, sessionB, bob).requireSuccess()
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            h.write(lobby.id, sessionB, down13, Letter('E')).requireSuccess()
            val out = h.write(lobby.id, sessionB, down23, Letter('L')).requireSuccess()

            val locked = out.events.filterIsInstance<LobbyEvent.WordLocked>()
            assertThat(locked).hasSize(1)
            // B's frame carries only the new cells, attributed to B.
            assertThat(locked[0].positions).containsExactlyInAnyOrder(down13, down23)
            assertThat(locked[0].lockedBy).isEqualTo(PlayerId(sessionB.value))

            val locks = out.value.game?.lockedPositions
            // First-writer-wins: the shared cell keeps A; the new cells belong to B.
            assertThat(locks?.get(cross03)).isEqualTo(PlayerId(sessionA.value))
            assertThat(locks?.get(across01)).isEqualTo(PlayerId(sessionA.value))
            assertThat(locks?.get(down13)).isEqualTo(PlayerId(sessionB.value))
            assertThat(locks?.get(down23)).isEqualTo(PlayerId(sessionB.value))
        }

    @Test
    fun `GameSolved and COMPLETED fire when the whole no-answer grid is locked (v1 wire reality)`() =
        runTest {
            // Production repro: grid strips LetterCell.answer, so completion must derive from locks.
            val puzzleWithoutAnswers =
                GamePuzzle(
                    id = UUID.fromString("0190e3c0-0000-7000-8000-000000000003"),
                    title = "Realistic v1 puzzle",
                    language = "fr",
                    width = 5,
                    height = 5,
                    cells =
                        listOf(
                            BlockCell(Position(0, 0)),
                            LetterCell(across01, answer = null),
                            LetterCell(across02, answer = null),
                            LetterCell(cross03, answer = null),
                            LetterCell(down13, answer = null),
                            LetterCell(down23, answer = null),
                        ),
                    clues =
                        listOf(
                            GameClue(acrossClueId, GameClueDirection.ACROSS, across01, 3, "PAS"),
                            GameClue(downClueId, GameClueDirection.DOWN, cross03, 3, "SEL"),
                        ),
                    createdAt = Instant.parse("2026-01-01T00:00:00Z"),
                )
            val gridAnswers =
                mapOf(
                    across01 to Letter('P'),
                    across02 to Letter('A'),
                    cross03 to Letter('S'),
                    down13 to Letter('E'),
                    down23 to Letter('L'),
                )
            val h = Harness(puzzleWithoutAnswers, answers = gridAnswers)
            val lobby = h.create(sessionA, alice).value
            h.start(lobby.id, sessionA).requireSuccess()

            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('A')).requireSuccess()
            h.write(lobby.id, sessionA, down13, Letter('E')).requireSuccess()
            h.write(lobby.id, sessionA, down23, Letter('L')).requireSuccess()
            val solved = h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()

            assertThat(solved.events.filterIsInstance<LobbyEvent.GameSolved>()).hasSize(1)
            assertThat(solved.value.state).isEqualTo(LobbyLifecycleState.COMPLETED)
            assertThat(solved.value.game?.completedAt).isNotNull()
        }

    @Test
    fun `a word grid could not judge says so, and is found once it is asked about again`() =
        runTest {
            val h = Harness(puzzle, failingPositions = setOf(across01, down23))
            val lobby = h.create(sessionA, alice).value
            h.join(lobby.id, sessionB, bob).requireSuccess()
            h.start(lobby.id, sessionA).requireSuccess()
            h.write(lobby.id, sessionA, down13, Letter('E')).requireSuccess()
            h.write(lobby.id, sessionA, down23, Letter('L')).requireSuccess()
            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()
            h.clock.advance(Duration.ofSeconds(1))
            val left = h.write(lobby.id, sessionB, across02, Letter('A')).requireSuccess()
            assertThat(left.events.drop(1)).containsExactly(LobbyEvent.WordsUnchecked)
            assertThat(h.recheck(lobby.id).requireSuccess().events).containsExactly(LobbyEvent.WordsUnchecked)

            h.wordValidator.failingPositions = emptySet()
            val last = h.repo.findById(lobby.id)!!.lastActivityAt
            val out = h.recheck(lobby.id).requireSuccess()

            // Alice ended SEL before Bob ended PAS, so the shared cell is hers; the time is that of the last letter.
            val found = out.events.filterIsInstance<LobbyEvent.WordLocked>().associate { it.lockedBy to it.positions }
            assertThat(found).isEqualTo(
                mapOf(PlayerId(sessionA.value) to setOf(cross03, down13, down23), PlayerId(sessionB.value) to setOf(across01, across02)),
            )
            assertThat(out.events.last()).isInstanceOf(LobbyEvent.GameSolved::class)
            assertThat(out.value.game?.completedAt).isEqualTo(last)
            assertThat(h.recheck(lobby.id).requireSuccess().events).containsExactly(LobbyEvent.AlreadySettled)
        }

    @Test
    fun `a word found late goes to its player, whichever of their devices wrote it`() =
        runTest {
            val h = Harness(puzzle, failingPositions = setOf(across01, down23))
            val account = UserId("33333333-3333-3333-3333-333333333333")
            val (first, second) = SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000003") to SessionId("0190e3a4-7a2c-7c9e-8f1a-000000000004")
            val lobby = h.create(sessionA, alice).value
            h.joinWithUserId(lobby.id, first, bob, lobby.code.value, account).requireSuccess()
            h.start(lobby.id, sessionA).requireSuccess()

            suspend fun write(
                device: SessionId,
                vararg letters: Pair<Position, Char>,
            ) = letters.forEach { (cell, letter) ->
                h.update(lobby.id, device, PlayerId.of(account, device), cell, Letter(letter)).requireSuccess()
            }
            write(first, cross03 to 'S', down13 to 'E', down23 to 'L')
            h.joinWithUserId(lobby.id, second, bob, code = null, account).requireSuccess()
            write(first, across01 to 'P', across02 to 'A')

            h.wordValidator.failingPositions = emptySet()
            val found =
                h
                    .recheck(lobby.id)
                    .requireSuccess()
                    .events
                    .filterIsInstance<LobbyEvent.WordLocked>()
            assertThat(found.map { it.lockedBy }).containsExactly(PlayerId.of(account, second))
        }

    @Test
    fun `asking again says nothing of a wrong word, nor of one still being written`() =
        runTest {
            val h = harness()
            val lobby = h.create(sessionA, alice).value
            assertThat(h.recheck(lobby.id).requireSuccess().events).isEmpty()
            h.start(lobby.id, sessionA).requireSuccess()
            h.write(lobby.id, sessionA, across01, Letter('P')).requireSuccess()
            h.write(lobby.id, sessionA, across02, Letter('Z')).requireSuccess()
            h.write(lobby.id, sessionA, cross03, Letter('S')).requireSuccess()
            assertThat(h.recheck(lobby.id).requireSuccess().events).isEmpty()
        }
}
