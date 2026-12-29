package com.bliss.identity.infrastructure.testdoubles

import com.bliss.identity.application.ports.AccountLinker
import com.bliss.identity.application.ports.UserProviderRepository
import com.bliss.identity.application.ports.UserRepository
import com.bliss.identity.domain.provider.UserProvider
import com.bliss.identity.domain.user.User
import com.bliss.identity.domain.user.UserId

class InMemoryAccountLinker(
    private val users: UserRepository,
    private val userProviders: UserProviderRepository,
) : AccountLinker {
    override suspend fun link(
        link: UserProvider,
        newAccount: User?,
    ): UserId {
        userProviders.findByProviderAndSubject(link.provider, link.subject)?.let { return it.userId }
        newAccount?.let { users.create(it) }
        userProviders.link(link)
        return link.userId
    }
}
