package com.bliss.grid.domain.correction

/** A maintainer correction to a corpus clue (or a blocklisted word), narrowed by [wordText]; [oldClueText] is null for a blocklist (ADR-0108, ADR-0110). */
data class ClueCorrection(
    val kind: Kind,
    val oldClueText: String? = null,
    val wordText: String? = null,
    val newClueText: String? = null,
    val reason: String? = null,
) {
    enum class Kind(
        val wire: String,
    ) {
        REPLACE("replace"),
        FORBID_CLUE("forbid_clue"),
        BLOCKLIST_WORD("blocklist_word"),
        ;

        companion object {
            fun fromWire(wire: String): Kind? = entries.firstOrNull { it.wire == wire }
        }
    }
}
