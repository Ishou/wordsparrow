package com.bliss.game.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.game.domain.DefinitionCell
import com.bliss.game.domain.GameArrow
import com.bliss.game.domain.GameDefinitionClue
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Position
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class PuzzlePayloadTest {
    private val hyphenated = GameDefinitionClue(UUID(7, 2), "Reine du tiramisu", GameArrow.RIGHT, separators = listOf(5))

    @Test
    fun `the hyphens of a compound answer survive storage`() {
        val puzzle = puzzle(hyphenated)

        val stored = Json.encodeToString(PuzzlePayload.from(puzzle))

        assertThat(Json.decodeFromString<PuzzlePayload>(stored).toDomain()).isEqualTo(puzzle)
    }

    @Test
    fun `a payload stored without the field still loads, with no hyphen`() {
        val stored =
            """{"id":"${UUID(7, 1)}","title":"Petite grille","language":"fr","width":5,"height":5,""" +
                """"cells":[{"kind":"definition","row":0,"column":0,"clues":[""" +
                """{"id":"${UUID(7, 2)}","text":"Reine du tiramisu","arrow":"RIGHT"}]}],""" +
                """"clues":[],"createdAt":"2026-05-02T15:30:00Z"}"""

        assertThat(Json.decodeFromString<PuzzlePayload>(stored).toDomain()).isEqualTo(puzzle(hyphenated.copy(separators = emptyList())))
    }

    private fun puzzle(clue: GameDefinitionClue) =
        GamePuzzle(
            id = UUID(7, 1),
            title = "Petite grille",
            language = "fr",
            width = 5,
            height = 5,
            cells = listOf(DefinitionCell(Position(0, 0), listOf(clue))),
            clues = emptyList(),
            createdAt = Instant.parse("2026-05-02T15:30:00Z"),
        )
}
