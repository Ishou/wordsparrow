package com.bliss.identity.application.usecases

import com.bliss.identity.application.ports.AccountLinker
import com.bliss.identity.application.ports.Clock
import com.bliss.identity.application.ports.EmailOtpChallengeRepository
import com.bliss.identity.application.ports.IdGenerator
import com.bliss.identity.application.ports.SessionRepository
import com.bliss.identity.application.ports.TokenHasher
import com.bliss.identity.application.ports.UserProviderRepository
import com.bliss.identity.application.ports.UserRepository
import com.bliss.identity.domain.provider.Provider
import com.bliss.identity.domain.provider.Subject
import com.bliss.identity.domain.provider.UserProvider
import com.bliss.identity.domain.session.Session
import com.bliss.identity.domain.session.SessionId
import com.bliss.identity.domain.user.DisplayName
import com.bliss.identity.domain.user.EmailAddress
import com.bliss.identity.domain.user.User
import com.bliss.identity.domain.user.UserId
import java.time.Instant

private val DEFAULT_DISPLAY_NAME = DisplayName.of("Joueur")

data class VerifyEmailOtpCommand(
    val email: String,
    val code: String,
    val cookieSecret: String?,
)

data class VerifyEmailOtpResult(
    val sessionId: SessionId,
    val userId: UserId,
)

class VerifyEmailOtpUseCase(
    private val challenges: EmailOtpChallengeRepository,
    private val hasher: TokenHasher,
    private val users: UserRepository,
    private val userProviders: UserProviderRepository,
    private val accountLinker: AccountLinker,
    private val sessions: SessionRepository,
    private val idGenerator: IdGenerator,
    private val clock: Clock,
) {
    suspend fun execute(command: VerifyEmailOtpCommand): VerifyEmailOtpResult {
        val email = EmailAddress.of(command.email)
        val now = clock.now()
        val challenge = challenges.findActiveByEmail(email, now) ?: throw VerifyEmailOtpError.NoChallenge()
        if (challenge.isExpired(now)) throw VerifyEmailOtpError.Expired()
        if (!challenges.takeAttempt(challenge.id)) throw VerifyEmailOtpError.Locked()
        if (command.cookieSecret == null || hasher.hash(command.cookieSecret) != challenge.bindingHash) {
            throw VerifyEmailOtpError.BindingMismatch()
        }
        if (hasher.hash(command.code) != challenge.codeHash) {
            throw VerifyEmailOtpError.CodeMismatch()
        }
        if (!challenges.consume(challenge.id, now)) throw VerifyEmailOtpError.NoChallenge()
        val userId = resolveAccount(email, now)
        users.updateLastSeenAt(userId, now)
        val sessionId = idGenerator.newSessionId()
        sessions.create(
            Session(
                id = sessionId,
                userId = userId,
                createdAt = now,
                lastSeenAt = now,
                revokedAt = null,
            ),
        )
        return VerifyEmailOtpResult(sessionId = sessionId, userId = userId)
    }

    // Option-B resolution (ADR-0091): link → same account; exactly-one email match → attach link; else fresh account.
    private suspend fun resolveAccount(
        email: EmailAddress,
        now: Instant,
    ): UserId {
        val subject = Subject.of(email.value)
        userProviders.findByProviderAndSubject(Provider.EMAIL, subject)?.let { return it.userId }
        val match = users.findByEmail(email).singleOrNull()
        if (match != null && userProviders.listForUser(match.id).any { it.provider == Provider.EMAIL }) {
            throw VerifyEmailOtpError.SecondEmailLink()
        }
        val userId = match?.id ?: idGenerator.newUserId()
        val newAccount =
            User(id = userId, displayName = DEFAULT_DISPLAY_NAME, createdAt = now, lastSeenAt = now, email = email.value)
                .takeIf { match == null }
        return accountLinker.link(
            UserProvider(
                userId = userId,
                provider = Provider.EMAIL,
                subject = subject,
                emailAtLink = email.value,
                linkedAt = now,
            ),
            newAccount,
        )
    }
}
