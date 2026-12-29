package com.bliss.identity.infrastructure.testdoubles

import com.bliss.identity.application.ports.EmailOtpChallengeRepository
import com.bliss.identity.domain.auth.ChallengeId
import com.bliss.identity.domain.auth.EmailOtpChallenge
import com.bliss.identity.domain.user.EmailAddress
import java.time.Instant

class InMemoryEmailOtpChallengeRepository : EmailOtpChallengeRepository {
    private val byId = LinkedHashMap<ChallengeId, EmailOtpChallenge>()
    private val forgotten = mutableSetOf<ChallengeId>()

    override suspend fun create(challenge: EmailOtpChallenge) {
        byId[challenge.id] = challenge
    }

    override suspend fun findActiveByEmail(
        email: EmailAddress,
        now: Instant,
    ): EmailOtpChallenge? =
        byId.values
            .filter { it.isFor(email) && !it.isExpired(now) && !it.isConsumed() }
            .maxByOrNull { it.createdAt }

    override suspend fun takeAttempt(id: ChallengeId): Boolean {
        val challenge = byId[id]?.takeUnless { it.isLocked() || it.isConsumed() } ?: return false
        byId[id] = challenge.withIncrementedAttempt()
        return true
    }

    override suspend fun consume(
        id: ChallengeId,
        at: Instant,
    ): Boolean {
        val challenge = byId[id]?.takeUnless { it.isConsumed() } ?: return false
        byId[id] = challenge.consumed(at)
        return true
    }

    override suspend fun countCreatedSince(
        email: EmailAddress,
        since: Instant,
    ): Int = byId.values.count { it.isFor(email) && !it.createdAt.isBefore(since) }

    override suspend fun countAllCreatedSince(since: Instant): Int = byId.values.count { !it.createdAt.isBefore(since) }

    override suspend fun countNewAccountCreatedSince(since: Instant): Int =
        byId.values.count { !it.accountExisted && !it.createdAt.isBefore(since) }

    override suspend fun latestCreatedAt(email: EmailAddress): Instant? =
        byId.values.filter { it.isFor(email) }.maxOfOrNull { it.createdAt }

    override suspend fun forget(email: EmailAddress) {
        forgotten += byId.values.filter { it.email == email }.map { it.id }
    }

    override suspend fun deleteCreatedBefore(limit: Instant): Int {
        val old = byId.values.filter { it.createdAt.isBefore(limit) }
        old.forEach { byId.remove(it.id) }
        return old.size
    }

    private fun EmailOtpChallenge.isFor(address: EmailAddress) = email == address && id !in forgotten
}
