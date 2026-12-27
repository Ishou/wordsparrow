package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEmpty
import com.bliss.grid.domain.generation.Themes
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

/** ADR-0097: the corpus loads from a directory volume (populated from object storage), not just the classpath. */
class CsvWordRepositoryFromDirTest {
    @Test
    fun `loads the corpus from a directory volume mirroring the classpath layout`(
        @TempDir tmp: Path,
    ) {
        val words = Files.createDirectories(tmp.resolve("words"))
        Files.writeString(
            words.resolve("words-fr.csv"),
            "word,language,length,frequency,difficulty,clue,source,source_license,lemma\n" +
                "chat,fr,4,1000,0.3,Félin domestique,bliss,CC0-1.0,chat\n" +
                "chien,fr,5,900,0.3,Ami fidèle,bliss,CC0-1.0,chien\n",
        )

        val repo = CsvWordRepository.frenchFromDir(tmp)

        assertThat(repo.findByLength(4)).isNotEmpty()
        assertThat(repo.findByLength(5)).isNotEmpty()
        assertThat(repo.findByLength(4).single { it.text == "CHAT" }.pos).isEqualTo("")
    }

    @Test
    fun `tags every form of a listed rare lemma, accents included, so a grid can cap them`(
        @TempDir tmp: Path,
    ) {
        val words = Files.createDirectories(tmp.resolve("words"))
        Files.writeString(
            words.resolve("words-fr.csv"),
            "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma\n" +
                "thénars,fr,7,0,,Saillies de la main,bliss,CC0-1.0,nom,thénar\n" +
                "mité,fr,4,0,,Troué par des larves,bliss,CC0-1.0,adj,mité\n" +
                "mite,fr,4,0,,Dévoreuse de laine,bliss,CC0-1.0,nom,mite\n",
        )
        Files.writeString(words.resolve("rare-lemmas.txt"), "mité\nthénar\n")

        val repo = CsvWordRepository.frenchFromDir(tmp)

        assertThat(
            repo
                .findByLength(7)
                .single()
                .clues
                .map { it.theme },
        ).isEqualTo(listOf<String?>(Themes.RARE))
        val themeByClue =
            repo
                .findByLength(4)
                .single()
                .clues
                .associate { it.text to it.theme }
        assertThat(themeByClue["Troué par des larves"]).isEqualTo(Themes.RARE)
        assertThat(themeByClue["Dévoreuse de laine"]).isEqualTo(null)
    }

    @Test
    fun `reads the optional pos column into Word for fill priority`(
        @TempDir tmp: Path,
    ) {
        val words = Files.createDirectories(tmp.resolve("words"))
        Files.writeString(
            words.resolve("words-fr.csv"),
            "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma\n" +
                "chat,fr,4,1000,0.3,Félin domestique,bliss,CC0-1.0,nom,chat\n",
        )

        val repo = CsvWordRepository.frenchFromDir(tmp)

        assertThat(repo.findByLength(4).single { it.text == "CHAT" }.pos).isEqualTo("nom")
    }

    @Test
    fun `bridges an inflected participle-adjective to its verb for family dedup`(
        @TempDir tmp: Path,
    ) {
        // grammalecte tags émanée as adj (lemma émané→EMANE); the corpus keeps that one lemma,
        // so grid dedup would miss that it is the same family as the verb émaner→EMANER. The
        // loader must bridge it from the grammalecte-derived participle edges (main resource).
        val words = Files.createDirectories(tmp.resolve("words"))
        Files.writeString(
            words.resolve("words-fr.csv"),
            "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma\n" +
                "émaner,fr,6,100,0.3,Provenir de,bliss,CC0-1.0,verbe,émaner\n" +
                "émanée,fr,6,100,0.3,Qui provient,bliss,CC0-1.0,adj,émané\n",
        )

        val repo = CsvWordRepository.frenchFromDir(tmp)

        assertThat(repo.surfaceLemmas().lemmasOf("EMANEE")).contains("EMANER")
    }

    @Test
    fun `bridges a Demonette simple derivational relation for family dedup`(
        @TempDir tmp: Path,
    ) {
        // saut/sauter is a Démonette `converts` (deverbal) relation; the corpus keeps saut as its
        // own noun lemma, so without the derivational edges the grid dedup misses that placing SAUT
        // and SAUTEE (lemma sauter) is a same-root repeat. The loader bridges it (ADR-0119 layer 2).
        // The edges file is Démonette-2-derived (ADR-0058 forbids redistributing it), so it is not
        // a main resource: it lives in the corpus dir alongside words-fr.csv, same as production.
        val words = Files.createDirectories(tmp.resolve("words"))
        Files.writeString(
            words.resolve("words-fr.csv"),
            "word,language,length,frequency,difficulty,clue,source,source_license,pos,lemma\n" +
                "saut,fr,4,100,0.3,Bond en l'air,bliss,CC0-1.0,nom,saut\n" +
                "sautée,fr,6,100,0.3,Revenue à la poêle,bliss,CC0-1.0,verbe,sauter\n",
        )
        val morphology = Files.createDirectories(tmp.resolve("morphology"))
        Files.writeString(
            morphology.resolve("derivational_family_edges.csv"),
            "lemma_a,lemma_b\nSAUT,SAUTER\n",
        )

        val repo = CsvWordRepository.frenchFromDir(tmp)

        assertThat(repo.surfaceLemmas().lemmasOf("SAUT")).contains("SAUTER")
    }

    @Test
    @DisabledIfEnvironmentVariable(named = "CORPUS_DIR", matches = ".+")
    fun `frenchCorpus fails fast when CORPUS_DIR is unset`() {
        // ADR-0097: the corpus is served from object storage, not the classpath.
        // With no CORPUS_DIR there is nothing to load, so it must throw.
        assertThrows<IllegalStateException> { CsvWordRepository.frenchCorpus() }
    }
}
