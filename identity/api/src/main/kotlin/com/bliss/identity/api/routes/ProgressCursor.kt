package com.bliss.identity.api.routes

import com.bliss.identity.application.ports.ProgressPosition
import com.bliss.identity.domain.progress.PuzzleId
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.Base64

// Wire form of a change-list position; opaque to clients, and holds no user (ADR-0126).
internal object ProgressCursor {
    private val latest: Long = micros(Instant.parse("3000-01-01T00:00:00Z"))

    fun encode(position: ProgressPosition): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString("${micros(position.updatedAt)}.${position.puzzleId}".toByteArray())

    fun decodeOrNull(raw: String): ProgressPosition? =
        try {
            val (time, puzzle) = String(Base64.getUrlDecoder().decode(raw)).split('.', limit = 2)
            val at = time.toLong()
            if (at in 0..latest) ProgressPosition(Instant.EPOCH.plus(at, ChronoUnit.MICROS), PuzzleId.parse(puzzle)) else null
        } catch (_: IllegalArgumentException) {
            null
        } catch (_: IndexOutOfBoundsException) {
            null
        }

    private fun micros(at: Instant): Long = ChronoUnit.MICROS.between(Instant.EPOCH, at)
}
