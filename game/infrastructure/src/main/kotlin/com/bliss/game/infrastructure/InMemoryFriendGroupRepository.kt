package com.bliss.game.infrastructure

import com.bliss.game.application.ports.FriendGroupRepository
import com.bliss.game.application.ports.TooManyGroupsException
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupPlayer
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** For a server without a database; it never hears of a deleted account. */
class InMemoryFriendGroupRepository : FriendGroupRepository {
    private val lock = Mutex()
    private val groups = mutableMapOf<GroupId, FriendGroup>()

    override suspend fun create(group: FriendGroup) =
        lock.withLock {
            refuseBeyondLimit(null, group)
            groups[group.id] = group
        }

    override suspend fun findByCode(code: GroupCode): FriendGroup? = lock.withLock { groups.values.find { it.code == code } }

    override suspend fun findByPlayer(player: GroupPlayer): List<FriendGroup> = lock.withLock { of(player) }

    override suspend fun mutate(
        id: GroupId,
        edit: (FriendGroup) -> FriendGroup?,
    ): FriendGroup? =
        lock.withLock {
            val before = groups[id] ?: return@withLock null
            val next = edit(before)
            if (next == null) {
                groups.remove(id)
            } else {
                refuseBeyondLimit(before, next)
                groups[id] = next
            }
            next
        }

    private fun of(player: GroupPlayer) = groups.values.filter { it.memberOf(player) != null }.sortedBy { it.memberOf(player)?.joinedAt }

    private fun refuseBeyondLimit(
        before: FriendGroup?,
        next: FriendGroup,
    ) {
        val known = before?.members?.map { it.id }.orEmpty()
        if (next.members.any { it.id !in known && of(it.player).size >= FriendGroup.MAX_PER_PLAYER }) throw TooManyGroupsException()
    }
}
