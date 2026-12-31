package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.domain.correction.ClueCorrection
import com.bliss.grid.domain.correction.ClueCorrections
import com.bliss.grid.domain.generation.SurfaceLemmas
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.domain.model.Word
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TimeMark
import kotlin.time.TimeSource

/** Overlays the active corrections onto a delegate corpus, re-read at most once per [REFRESH_AFTER] (ADR-0108). */
class CorrectionAwareWordRepository(
    private val delegate: WordRepository,
    private val timeSource: TimeSource = TimeSource.Monotonic,
    private val corrections: () -> List<ClueCorrection>,
) : WordRepository {
    private class Snapshot(
        val revision: Int,
        val source: List<ClueCorrection>,
    ) {
        val index = ClueCorrections(source)
    }

    private var snapshot = Snapshot(revision = 0, source = emptyList())
    private var staleAt: TimeMark? = null

    private fun current(): Snapshot =
        synchronized(this) {
            if (staleAt?.hasPassedNow() != false) {
                val latest = corrections()
                if (snapshot.source != latest) snapshot = Snapshot(snapshot.revision + 1, latest)
                staleAt = timeSource.markNow() + REFRESH_AFTER
            }
            snapshot
        }

    override fun revision(): Int = current().revision

    override fun findByLength(length: Int): List<Word> = correct(delegate.findByLength(length))

    override fun findByLengthAndPattern(
        length: Int,
        pattern: Map<Int, Char>,
    ): List<Word> = correct(delegate.findByLengthAndPattern(length, pattern))

    override fun findByText(text: String): Word? = delegate.findByText(text)?.let { current().index.applyTo(it) }

    // Corrections only rewrite or drop a clue; lemma membership is unchanged (a word-scoped last-clue forbid is rejected at record time).
    override fun containsLemma(text: String): Boolean = delegate.containsLemma(text)

    override fun surfaceLemmas(): SurfaceLemmas = delegate.surfaceLemmas()

    override fun hardWords(): Set<String> = delegate.hardWords()

    private fun correct(words: List<Word>): List<Word> {
        val index = current().index
        return words.mapNotNull(index::applyTo)
    }

    companion object {
        // One generation asks for the revision on every fill attempt; this bounds the reads without delaying a correction.
        val REFRESH_AFTER = 1.seconds
    }
}
