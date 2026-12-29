package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.generation.CellArray
import com.bliss.grid.domain.model.Word
import kotlin.random.Random

/** An author's word as the fill sees it; [known] tells whether the lexicon has it. */
internal class AuthorWord(
    val entry: AuthorEntry,
    val word: Word,
    val known: Boolean,
)

/** Where an author's word lies: its first letter and its axis. */
internal data class Spot(
    val word: AuthorWord,
    val row: Int,
    val column: Int,
    val across: Boolean,
)

/** A grid laid out around an author's words; row 0/column 0 alternate clue and letter cells per ADR-0039. */
internal class AuthorBoard(
    val width: Int,
    val height: Int,
    private val fragments: LetterFragments,
    private val random: Random,
) {
    val size: Int = width * height
    val black = BooleanArray(size)

    /** Clue cells that the frame or an author's word cannot do without. */
    val pinned = BooleanArray(size)
    val letters = CharArray(size) { NO_LETTER }
    val acrossWord = arrayOfNulls<AuthorWord>(size)
    val downWord = arrayOfNulls<AuthorWord>(size)
    private val placed = mutableListOf<Spot>()
    val spots: List<Spot> get() = placed

    /** Cells the layout may still turn into a clue cell or back, in order. */
    var freeCells: List<Int> = emptyList()
        private set

    init {
        pinFrame()
        findFreeCells()
    }

    /** Lays every word, the longest first; false when one finds no room. */
    fun placeAll(words: List<AuthorWord>): Boolean =
        words.sortedByDescending { it.word.text.length + random.nextDouble() * ORDER_JITTER }.all(::place)

    /** Takes one word up and lays it again elsewhere; false, with the word still up, when it finds no room. */
    fun relocate(spot: Spot): Boolean {
        layOut(placed - spot)
        return place(spot.word)
    }

    private fun place(word: AuthorWord): Boolean {
        val spot = bestSpot(word) ?: return false
        put(spot)
        findFreeCells()
        return true
    }

    fun save(): Saved = Saved(placed.toList(), black.copyOf())

    fun restore(saved: Saved) {
        layOut(saved.spots)
        saved.black.copyInto(black)
    }

    class Saved(
        val spots: List<Spot>,
        val black: BooleanArray,
    )

    fun isFrame(cell: Int): Boolean = cell < width || cell % width == 0

    fun toCells(): CellArray =
        CellArray(width, height).also { cells ->
            for (cell in 0 until size) if (black[cell]) cells.set(cell / width, cell % width, CellArray.BLACK)
        }

    /** Takes the clue cells of [cells], unless that would cost a pinned one or a letter of the author. */
    fun adopt(cells: CellArray): Boolean {
        val wanted = BooleanArray(size) { cells.isBlack(it / width, it % width) }
        if ((0 until size).any { if (wanted[it]) letters[it] != NO_LETTER else pinned[it] }) return false
        wanted.copyInto(black)
        return true
    }

    private fun pinFrame() {
        for (column in 0 until width step 2) pin(column)
        for (row in 0 until height step 2) pin(row * width)
    }

    private fun pin(cell: Int) {
        black[cell] = true
        pinned[cell] = true
    }

    /** Lays exactly [spots]; clue cells already on the board stay unless a letter takes their place. */
    internal fun layOut(spots: List<Spot>) {
        letters.fill(NO_LETTER)
        acrossWord.fill(null)
        downWord.fill(null)
        pinned.fill(false)
        placed.clear()
        pinFrame()
        spots.forEach(::put)
        findFreeCells()
    }

    private fun findFreeCells() {
        freeCells = (0 until size).filter { !isFrame(it) && !pinned[it] && letters[it] == NO_LETTER }
    }

    private fun put(spot: Spot) {
        val step = if (spot.across) 1 else width
        val start = spot.row * width + spot.column
        val text = spot.word.word.text
        for ((k, letter) in text.withIndex()) {
            val cell = start + k * step
            letters[cell] = letter
            black[cell] = false
            (if (spot.across) acrossWord else downWord)[cell] = spot.word
        }
        val along = if (spot.across) spot.column else spot.row
        if (along > 0) pin(start - step)
        if (along + text.length < (if (spot.across) width else height)) pin(start + text.length * step)
        placed += spot
    }

    private fun bestSpot(word: AuthorWord): Spot? {
        var best: Spot? = null
        var bestScore = Double.NEGATIVE_INFINITY
        for (across in listOf(true, false)) {
            for (cell in 0 until size) {
                val spot = Spot(word, cell / width, cell % width, across)
                val score = (score(spot) ?: continue) + random.nextDouble() * SPOT_JITTER
                if (score > bestScore) {
                    bestScore = score
                    best = spot
                }
            }
        }
        return best
    }

    /** How good a spot is, or null when the word cannot lie there. */
    internal fun score(spot: Spot): Double? {
        val text = spot.word.word.text
        val along = if (spot.across) spot.column else spot.row
        val side = if (spot.across) spot.row else spot.column
        val room = if (spot.across) width else height
        val step = if (spot.across) 1 else width
        val start = spot.row * width + spot.column
        if (side == 0 || along + text.length > room) return null
        // From the edge, the clue sits on the frame beside the first letter, and only every other cell of it is a clue cell.
        if (along == 0 && side % 2 == 0) return null
        var score = 0.0
        if (along > 0) score += scoreOfNewBlack(start - step, closesWord = false) ?: return null
        if (along + text.length < room) score += scoreOfNewBlack(start + text.length * step, closesWord = true) ?: return null
        for ((k, letter) in text.withIndex()) score += scoreOfLetter(start + k * step, letter, spot) ?: return null
        return score
    }

    private fun scoreOfNewBlack(
        cell: Int,
        closesWord: Boolean,
    ): Double? {
        if (pinned[cell]) return 0.0
        if (letters[cell] != NO_LETTER || isFrame(cell)) return null
        val touching = neighbours(cell).count { pinned[it] }
        if (touching > 1 || (closesWord && !canLead(cell))) return null
        return -BLACK_COST - touching * TOUCHING_COST
    }

    /** A clue cell must have room on its right or below for the word it asks. */
    private fun canLead(cell: Int): Boolean =
        (cell % width < width - 1 && !pinned[cell + 1]) || (cell / width < height - 1 && !pinned[cell + width])

    private fun scoreOfLetter(
        cell: Int,
        letter: Char,
        spot: Spot,
    ): Double? {
        val sameAxis = if (spot.across) acrossWord else downWord
        if (pinned[cell] || sameAxis[cell] != null) return null
        if (letters[cell] == NO_LETTER) {
            val beside = lettersBeside(cell, letter, if (spot.across) width else 1)
            if (beside.length == 1) return 0.0
            if (beside.length > LetterFragments.LONGEST || beside !in fragments) return null
            return -(beside.length - 1) * SIDE_BY_SIDE_COST
        }
        if (letters[cell] != letter) return null
        val crossed = if (spot.across) downWord[cell] else acrossWord[cell]
        return if (spot.word.known || crossed?.known != false) CROSSING_GAIN else -UNKNOWN_CROSSING_COST
    }

    /** The letters that [letter] would join across the axis of its word. */
    private fun lettersBeside(
        cell: Int,
        letter: Char,
        step: Int,
    ): String {
        val before = generateSequence(cell - step) { it - step }.takeWhile { holdsLetter(it, cell, step) }.map { letters[it] }
        val after = generateSequence(cell + step) { it + step }.takeWhile { holdsLetter(it, cell, step) }.map { letters[it] }
        return before.joinToString("").reversed() + letter + after.joinToString("")
    }

    private fun holdsLetter(
        cell: Int,
        from: Int,
        step: Int,
    ): Boolean = cell in 0 until size && (step == width || cell / width == from / width) && letters[cell] != NO_LETTER

    private fun neighbours(cell: Int): List<Int> =
        listOfNotNull(
            (cell - width).takeIf { it >= 0 },
            (cell + width).takeIf { it < size },
            (cell - 1).takeIf { cell % width > 0 },
            (cell + 1).takeIf { cell % width < width - 1 },
        )

    companion object {
        const val NO_LETTER: Char = '.'
        private const val ORDER_JITTER = 4.0
        private const val SPOT_JITTER = 5.0
        private const val CROSSING_GAIN = 4.0
        private const val UNKNOWN_CROSSING_COST = 8.0
        private const val SIDE_BY_SIDE_COST = 1.5
        private const val BLACK_COST = 1.0
        private const val TOUCHING_COST = 1.5
    }
}
