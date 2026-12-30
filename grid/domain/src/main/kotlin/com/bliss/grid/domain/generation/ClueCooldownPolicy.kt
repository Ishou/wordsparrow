package com.bliss.grid.domain.generation

/** Cooldown key for a (word, clue) pair; keyed on text (not a fabricated id) because Word.clues indices are fragile across CSV regenerations (ADR-0031). */
data class ClueId(
    val wordText: String,
    val clueText: String,
)

/** Pure-domain read seam for clue cooldown; see ADR-0031. [Inert] disables all filtering. */
fun interface ClueCooldownPolicy {
    fun isOnCooldown(id: ClueId): Boolean

    /** An answer the player saw recently: tried last, never refused, since a grid cannot do without its short fillers. */
    fun isRecentAnswer(wordText: String): Boolean = false

    /** Days since each clue was last shown, a missing one never; null when nobody keeps count (ADR-0123). */
    val daysSinceShown: Map<ClueId, Long>? get() = null

    companion object {
        val Inert: ClueCooldownPolicy = ClueCooldownPolicy { false }

        fun fromSet(
            onCooldown: Set<ClueId>,
            daysSinceShown: Map<ClueId, Long>? = null,
        ): ClueCooldownPolicy = if (onCooldown.isEmpty() && daysSinceShown == null) Inert else SetPolicy(onCooldown, daysSinceShown)
    }

    private class SetPolicy(
        private val onCooldown: Set<ClueId>,
        override val daysSinceShown: Map<ClueId, Long>?,
    ) : ClueCooldownPolicy {
        private val recentAnswers = onCooldown.mapTo(HashSet()) { it.wordText }

        override fun isOnCooldown(id: ClueId): Boolean = id in onCooldown

        override fun isRecentAnswer(wordText: String): Boolean = wordText in recentAnswers
    }
}
