package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.generation.Lexicon

private const val LONGEST_WORD_READ = 12

/** Runs of a few letters found inside the words of the lexicon: two author words side by side must leave only such runs. */
internal class LetterFragments(
    lexicon: Lexicon,
) {
    private val known: Set<String> =
        buildSet {
            for (length in 2..minOf(LONGEST_WORD_READ, lexicon.maxLength)) {
                for (word in lexicon.words[length]) {
                    for (size in 2..minOf(LONGEST, length)) for (start in 0..length - size) add(word.text.substring(start, start + size))
                }
            }
        }

    operator fun contains(letters: String): Boolean = letters in known

    companion object {
        /** Longer runs leave the filler too little choice to be worth trying. */
        const val LONGEST: Int = 4
    }
}
