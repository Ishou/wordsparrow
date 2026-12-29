package com.bliss.identity.application.usecases

import com.bliss.identity.application.ports.Clock
import com.bliss.identity.application.ports.EmailOtpChallengeRepository
import java.time.Duration

/** Erases the sign-in code requests, and the address each one holds, once no send budget counts them. */
class PurgeSignInCodesUseCase(
    private val signInCodes: EmailOtpChallengeRepository,
    private val clock: Clock,
) {
    suspend fun execute(): Int = signInCodes.deleteCreatedBefore(clock.now().minus(KEPT_FOR))

    companion object {
        /** The longest month: the monthly budgets count from its first day. */
        val KEPT_FOR: Duration = Duration.ofDays(31)
    }
}
