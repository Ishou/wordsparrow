package com.bliss.game.infrastructure

import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.SessionId

class InMemoryFriendGroupRepositoryTest : FriendGroupRepositoryContract() {
    override val repo = InMemoryFriendGroupRepository()

    override suspend fun guest() = GroupPlayer.Guest(SessionId.unheld())
}
