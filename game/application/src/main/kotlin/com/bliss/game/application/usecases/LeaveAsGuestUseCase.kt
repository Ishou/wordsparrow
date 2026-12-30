package com.bliss.game.application.usecases

import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.analytics.AnalyticsEvent

/** What the others must hear of: nothing when the guest held no seat. */
data class GuestLeave(
    val events: List<LobbyEvent>,
    val wasHost: Boolean,
)

/** Drops the guest seat of a session, from a list of games (ADR-0098 amendment 2026-12-30). The caller has checked the secret of the session. */
class LeaveAsGuestUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
    ): GuestLeave {
        val guest = PlayerId.of(null, sessionId)
        var seated = false
        var wasHost = false
        repo.mutate(lobbyId) { lobby ->
            seated = lobby.hasJoined(guest)
            wasHost = lobby.isCurrentOwner(sessionId, userId = null)
            // An ownerless lobby still lists its last host by session.
            val lastHost = lobby.isOwnerless() && lobby.isOwner(sessionId)
            if (!seated && !lastHost) return@mutate lobby
            lobby
                .copy(
                    players = lobby.players - guest,
                    ownerSessionId = if (lastHost) SessionId.ANON else lobby.ownerSessionId,
                    lastActivityAt = clock.now(),
                ).takeUnless { it.isDefunct() }
        }
        if (!seated) return GuestLeave(emptyList(), wasHost = false)
        analyticsEventSink.record(AnalyticsEvent.LobbyLeft, sessionId)
        return GuestLeave(listOf(LobbyEvent.PlayerLeft(sessionId, guest)), wasHost)
    }
}
