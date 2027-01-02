package com.bliss.game.application.usecases

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.FriendGroupRepository
import com.bliss.game.application.ports.TooManyGroupsException
import com.bliss.game.domain.FinishTime
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupMember
import com.bliss.game.domain.GroupMemberId
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.UserId
import org.slf4j.LoggerFactory
import java.time.LocalDate
import java.time.ZoneOffset

enum class GroupError {
    /** Also the answer to somebody who is not a member. */
    NOT_FOUND,
    NOT_CREATOR,
    FULL,
    TOO_MANY,
    DAY_CLOSED,
}

sealed interface GroupOutcome<out T> {
    data class Done<T>(
        val value: T,
    ) : GroupOutcome<T>

    data class Refused(
        val error: GroupError,
    ) : GroupOutcome<Nothing>
}

/** What a player does in their groups (ADR-0140). The caller has proved who [GroupPlayer] is. */
class FriendGroupUseCases(
    private val repo: FriendGroupRepository,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FriendGroupUseCases::class.java)

    /** Today and the day before, as the daily grids count them. */
    fun days(): List<LocalDate> = LocalDate.ofInstant(clock.now(), ZoneOffset.UTC).let { listOf(it, it.minusDays(1)) }

    suspend fun list(player: GroupPlayer): List<FriendGroup> {
        val today = days().first()
        return repo.findByPlayer(player).mapNotNull { group ->
            if (group.memberOf(player)?.seenOn == today) group else repo.mutate(group.id) { it.seenBy(player, today) }
        }
    }

    suspend fun create(
        creator: GroupPlayer.Account,
        pseudonym: Pseudonym,
        name: GroupName,
    ): GroupOutcome<FriendGroup> =
        withinLimit {
            val group = FriendGroup.create(name, creator, pseudonym, clock.now())
            repo.create(group)
            GroupOutcome.Done(group)
        }

    suspend fun invitation(code: GroupCode): FriendGroup? = repo.findByCode(code)

    suspend fun join(
        player: GroupPlayer,
        pseudonym: Pseudonym,
        code: GroupCode,
    ): GroupOutcome<FriendGroup?> {
        val id = repo.findByCode(code)?.id ?: return GroupOutcome.Refused(GroupError.NOT_FOUND)
        return withinLimit {
            change(id) { group ->
                when {
                    group.code != code -> Edit.Refuse(GroupError.NOT_FOUND)
                    group.isFull && group.memberOf(player) == null -> Edit.Refuse(GroupError.FULL)
                    else -> Edit.Keep(group.joinedBy(player, pseudonym, clock.now()))
                }
            }
        }
    }

    suspend fun rename(
        player: GroupPlayer,
        id: GroupId,
        name: GroupName,
    ): GroupOutcome<FriendGroup?> = change(id) { group -> group.asCreator(player) { Edit.Keep(group.copy(name = name)) } }

    suspend fun changeCode(
        player: GroupPlayer,
        id: GroupId,
    ): GroupOutcome<FriendGroup?> = change(id) { group -> group.asCreator(player) { Edit.Keep(group.withNewCode()) } }

    /** Null once the group has ended. Removing somebody else changes the code, even when they have left already. */
    suspend fun remove(
        player: GroupPlayer,
        id: GroupId,
        memberId: GroupMemberId,
    ): GroupOutcome<FriendGroup?> =
        change(id) { group ->
            group.asMember(player) { me ->
                when {
                    me.id == memberId -> Edit.Keep(group.without(memberId))
                    me.isCreator -> Edit.Keep(group.removedByCreator(memberId))
                    else -> Edit.Refuse(GroupError.NOT_CREATOR)
                }
            }
        }

    /** How many groups were told: none for a player without a group, who leaves no trace. */
    suspend fun finish(
        player: GroupPlayer,
        day: LocalDate,
        time: FinishTime?,
    ): GroupOutcome<Int> {
        val open = days()
        if (day !in open) return GroupOutcome.Refused(GroupError.DAY_CLOSED)
        return GroupOutcome.Done(everyGroupOf(player) { group, _ -> group.finishedBy(player, day, time).seenBy(player, open.first()) })
    }

    suspend fun signIn(
        guest: GroupPlayer.Guest,
        account: GroupPlayer.Account,
        pseudonym: Pseudonym,
    ): Int = everyGroupOf(guest) { group, _ -> group.signedIn(guest, account, pseudonym) }

    suspend fun renameAccount(
        userId: UserId,
        pseudonym: Pseudonym,
    ): Int =
        GroupPlayer.Account(userId).let { account ->
            everyGroupOf(account) { group, _ -> group.joinedBy(account, pseudonym, clock.now()) }
        }

    /** For a deleted account or an erased guest; their groups end with them when nobody else is there. */
    suspend fun erase(player: GroupPlayer): Int = everyGroupOf(player) { group, me -> group.without(me.id) }

    /** Forgets what ADR-0140 §7 no longer keeps. */
    suspend fun sweep() {
        val forgotten = repo.forgetFinishes(days().last())
        val cutoff = days().first().minusMonths(UNSEEN_MONTHS)
        val unseen = repo.findUnseen(cutoff).onEach { id -> repo.mutate(id) { it.withoutUnseenSince(cutoff) } }.size
        if (forgotten + unseen > 0) log.info("friend_group.gc.forgotten days={} groupsWithUnseenMembers={}", forgotten, unseen)
    }

    private suspend fun everyGroupOf(
        player: GroupPlayer,
        edit: (FriendGroup, GroupMember) -> FriendGroup?,
    ): Int {
        val found = repo.findByPlayer(player)
        for ((id) in found) {
            repo.mutate(id) { group ->
                val me = group.memberOf(player)
                if (me == null) group else edit(group, me)
            }
        }
        return found.size
    }

    private sealed interface Edit {
        data class Keep(
            val group: FriendGroup?,
        ) : Edit

        data class Refuse(
            val error: GroupError,
        ) : Edit
    }

    private suspend fun change(
        id: GroupId,
        edit: (FriendGroup) -> Edit,
    ): GroupOutcome<FriendGroup?> {
        var error: GroupError? = GroupError.NOT_FOUND
        val stored =
            repo.mutate(id) { group ->
                when (val result = edit(group)) {
                    is Edit.Keep -> result.group.also { error = null }
                    is Edit.Refuse -> group.also { error = result.error }
                }
            }
        return error?.let { GroupOutcome.Refused(it) } ?: GroupOutcome.Done(stored)
    }

    private fun FriendGroup.asMember(
        player: GroupPlayer,
        edit: (GroupMember) -> Edit,
    ): Edit = memberOf(player)?.let(edit) ?: Edit.Refuse(GroupError.NOT_FOUND)

    private fun FriendGroup.asCreator(
        player: GroupPlayer,
        edit: () -> Edit,
    ): Edit = asMember(player) { if (it.isCreator) edit() else Edit.Refuse(GroupError.NOT_CREATOR) }

    private suspend fun <T> withinLimit(write: suspend () -> GroupOutcome<T>): GroupOutcome<T> =
        try {
            write()
        } catch (_: TooManyGroupsException) {
            GroupOutcome.Refused(GroupError.TOO_MANY)
        }

    private companion object {
        const val UNSEEN_MONTHS = 12L
    }
}
