package com.bliss.game.application.ports

import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupPlayer
import java.time.LocalDate

/** Throws [AccountDeletedException] when a write gives a line to a deleted account, and [GuestForgottenException] to a guest without a remembered secret. */
interface FriendGroupRepository {
    /** Throws [TooManyGroupsException] like [mutate]. */
    suspend fun create(group: FriendGroup)

    suspend fun findByCode(code: GroupCode): FriendGroup?

    /** In the order in which [player] joined them. */
    suspend fun findByPlayer(player: GroupPlayer): List<FriendGroup>

    /** Runs [edit] alone on the group, whose end it says with null; returns what is stored afterwards. Throws [TooManyGroupsException] when a new member has [FriendGroup.MAX_PER_PLAYER] groups already. */
    suspend fun mutate(
        id: GroupId,
        edit: (FriendGroup) -> FriendGroup?,
    ): FriendGroup?

    /** Groups with a member last seen before [cutoff]. */
    suspend fun findUnseen(cutoff: LocalDate): List<GroupId>

    /** Forgets the days finished before [day]; returns how many. */
    suspend fun forgetFinishes(day: LocalDate): Int
}

class TooManyGroupsException : RuntimeException("the player is in too many groups")

/** The secret of a guest may be cleaned up just before they join: once it is remembered again, they can. */
class GuestForgottenException : RuntimeException("the secret of the guest is not remembered")
