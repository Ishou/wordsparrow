package com.bliss.identity.infrastructure.usecases

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.identity.application.usecases.PurgeSignInCodesUseCase
import com.bliss.identity.domain.auth.ChallengeId
import com.bliss.identity.domain.auth.EmailOtpChallenge
import com.bliss.identity.domain.user.EmailAddress
import com.bliss.identity.infrastructure.testdoubles.FixedClock
import com.bliss.identity.infrastructure.testdoubles.InMemoryEmailOtpChallengeRepository
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class PurgeSignInCodesUseCaseTest {
    @Test
    fun `on the last evening of a long month, every request of that month is still counted`() =
        runTest {
            val signInCodes = InMemoryEmailOtpChallengeRepository()
            val monthStart = Instant.parse("2027-01-01T00:00:00Z")
            listOf(monthStart.minusSeconds(3600), monthStart).forEach { signInCodes.create(requestedAt(it)) }

            val erased = PurgeSignInCodesUseCase(signInCodes, FixedClock(Instant.parse("2027-01-31T23:59:59Z"))).execute()

            assertThat(erased).isEqualTo(1)
            assertThat(signInCodes.countAllCreatedSince(monthStart)).isEqualTo(1)
        }

    private fun requestedAt(at: Instant) =
        EmailOtpChallenge(
            id = ChallengeId(UUID.randomUUID()),
            email = EmailAddress.of("alice@example.com"),
            codeHash = "code",
            bindingHash = "binding",
            attempts = 0,
            accountExisted = false,
            createdAt = at,
            expiresAt = at.plusSeconds(600),
            consumedAt = null,
        )
}
