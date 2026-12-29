package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEqualTo
import com.bliss.grid.domain.generation.Themes
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

class CsvWordRepositoryThemeMergeTest {
    @Test
    fun `a surface listed in two theme overlays keeps a themed clue from each`() {
        val repo =
            CsvWordRepository.fromClasspath(
                "/words/theme-merge-main-fixture.csv",
                listOf(
                    "chem" to "/words/theme-merge-chem-fixture.csv",
                    "sigle" to "/words/theme-merge-sigle-fixture.csv",
                ),
            )
        val ag = repo.findByLength(2).single { it.text == "AG" }
        // Both overlays' clues survive (was: later overlay clobbered the earlier).
        assertThat(ag.clues.map { it.text }).containsExactlyInAnyOrder("Argent", "Assemblée générale")
        assertThat(ag.clues.map { it.theme }).containsExactlyInAnyOrder("chem", "sigle")
    }

    @Test
    fun `a hyphenated compound word present in both main corpus and a theme overlay keeps its separators`() {
        val repo =
            CsvWordRepository.fromClasspath(
                "/words/theme-merge-hyphen-main-fixture.csv",
                listOf("meteo" to "/words/theme-merge-hyphen-overlay-fixture.csv"),
            )
        val word = repo.findByLength(9).single { it.text == "ARCENCIEL" }
        // Regression guard: the overlay-merge path used to reconstruct Word without separators.
        assertThat(word.separators).containsExactly(3, 5)
        assertThat(word.clues.map { it.text }).containsExactlyInAnyOrder("Phénomène optique", "Météo")
    }

    @Test
    fun `a hyphenated compound word present only in a theme overlay keeps its separators`() {
        val repo =
            CsvWordRepository.fromClasspath(
                "/words/theme-merge-main-fixture.csv",
                listOf("meteo" to "/words/theme-merge-hyphen-overlay-fixture.csv"),
            )
        val word = repo.findByLength(9).single { it.text == "ARCENCIEL" }
        // Regression guard: theme-stamping used to reconstruct Word without separators.
        assertThat(word.separators).containsExactly(3, 5)
    }

    @Test
    fun `a word also listed in an overlay keeps its part of speech`(
        @TempDir dir: Path,
    ) {
        val words = Files.createDirectories(dir.resolve("words/themed")).parent
        val header = "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma"
        Files.writeString(words.resolve("words-fr.csv"), "$header\nsteak,fr,5,100000,,Viande,bliss,CC0-1.0,nom,steak\n")
        Files.writeString(words.resolve("themed/playful.csv"), "$header\nsteak,fr,5,100000,,Saignant,bliss,CC0-1.0,nom,steak\n")

        val steak = CsvWordRepository.frenchFromDir(dir).findByLength(5).single()

        // The filler ranks a word without a part of speech last, so losing it hides the word.
        assertThat(steak.pos).isEqualTo("nom")
        assertThat(steak.clues.map { it.theme }).containsExactly(null, Themes.PLAYFUL)
    }

    @Test
    fun `an abbreviation without a theme counts against its own cap, so the per-grid cap reaches it`(
        @TempDir dir: Path,
    ) {
        val header = "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma"
        val rows =
            listOf("pl" to "sigle", "cg" to "abr", "or" to "nom").map { (word, pos) ->
                "$word,fr,2,100000,,Clue,bliss,CC0-1.0,$pos,$word"
            }
        Files.writeString(
            Files.createDirectories(dir.resolve("words")).resolve("words-fr.csv"),
            (listOf(header) + rows).joinToString("\n", postfix = "\n"),
        )

        val themes = CsvWordRepository.frenchFromDir(dir).findByLength(2).associate { it.text to it.clues.single().theme }

        assertThat(themes).isEqualTo(mapOf("PL" to Themes.SIGLE, "CG" to Themes.ABBREV, "OR" to null))
    }

    @Test
    fun `a listed clue carries its genre in the main corpus and in an overlay, on that word only`(
        @TempDir dir: Path,
    ) {
        val words = Files.createDirectories(dir.resolve("words/themed")).parent
        val header = "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma"
        Files.writeString(
            words.resolve("words-fr.csv"),
            "$header\nêta,fr,3,100000,,Lettre grecque,bliss,CC0-1.0,nom,êta\nêta,fr,3,100000,,Séparatistes,bliss,CC0-1.0,nom,êta\n" +
                "rho,fr,3,100000,,Lettre grecque,bliss,CC0-1.0,nom,rho\n",
        )
        Files.writeString(words.resolve("themed/playful.csv"), "$header\npsi,fr,3,100000,,Grecque en trident,bliss,CC0-1.0,nom,psi\n")
        Files.writeString(words.resolve("clue-genres.csv"), "word,clue,genre\neta,Lettre grecque,greek\npsi,Grecque en trident,greek\n")

        val genres =
            CsvWordRepository.frenchFromDir(dir).findByLength(3).associate { word -> word.text to word.clues.map { it.genre } }

        assertThat(genres).isEqualTo(mapOf("ETA" to listOf("greek", null), "RHO" to listOf(null), "PSI" to listOf("greek")))
    }
}
