package com.bliss.identity.application.ports

import com.bliss.identity.domain.provider.UserProvider
import com.bliss.identity.domain.user.User
import com.bliss.identity.domain.user.UserId

interface AccountLinker {
    /** Records [link] with [newAccount], both or neither, and gives the account that holds it: an earlier one if the subject was already linked. */
    suspend fun link(
        link: UserProvider,
        newAccount: User? = null,
    ): UserId
}
