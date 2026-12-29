package com.bliss.identity.application.ports

import com.bliss.identity.domain.auth.ChallengeId
import com.bliss.identity.domain.auth.EmailOtpChallenge
import com.bliss.identity.domain.user.EmailAddress
import java.time.Instant

interface EmailOtpChallengeRepository {
    suspend fun create(challenge: EmailOtpChallenge)

    /** Newest non-expired, non-consumed challenge for the email; null if none. */
    suspend fun findActiveByEmail(
        email: EmailAddress,
        now: Instant,
    ): EmailOtpChallenge?

    /** Counts one more attempt; false, and nothing counted, when none is left or the challenge is consumed. */
    suspend fun takeAttempt(id: ChallengeId): Boolean

    /** True for one caller only, whatever the number of simultaneous ones. */
    suspend fun consume(
        id: ChallengeId,
        at: Instant,
    ): Boolean

    suspend fun countCreatedSince(
        email: EmailAddress,
        since: Instant,
    ): Int

    /** Count of challenges created since [since] classified as new-account (account_existed = false). */
    suspend fun countNewAccountCreatedSince(since: Instant): Int

    /** Global send-budget proxy: challenges created since [since] across all emails. */
    suspend fun countAllCreatedSince(since: Instant): Int

    suspend fun latestCreatedAt(email: EmailAddress): Instant?

    /** Drops the address but keeps the challenge, which still counts against the send budgets. */
    suspend fun forget(email: EmailAddress)

    suspend fun deleteCreatedBefore(limit: Instant): Int
}
