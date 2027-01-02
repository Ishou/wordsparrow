package com.bliss.game.domain

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** Who is behind a member: never shown to the others (ADR-0140). */
sealed interface GroupPlayer {
    data class Account(
        val userId: UserId,
    ) : GroupPlayer

    data class Guest(
        val sessionId: SessionId,
    ) : GroupPlayer
}

@JvmInline
value class FinishTime(
    val seconds: Int,
) {
    init {
        require(seconds in 1 until MAX_SECONDS) { "FinishTime must be between a second and a hundred hours" }
    }

    private companion object {
        const val MAX_SECONDS = 360_000
    }
}

/** [time] is null when the reader may not see it yet as when there is none, so that nothing tells the two apart. */
data class GroupFinish(
    val memberId: GroupMemberId,
    val time: FinishTime?,
)

data class GroupMember(
    val id: GroupMemberId,
    val player: GroupPlayer,
    val pseudonym: Pseudonym,
    val joinedAt: Instant,
    /** Only decides when to forget the member: no answer carries it. */
    val seenOn: LocalDate,
    val isCreator: Boolean = false,
    /** By day of the small daily grid; a null time is a grid finished without one. */
    val finishes: Map<LocalDate, FinishTime?> = emptyMap(),
) {
    init {
        require(!isCreator || player is GroupPlayer.Account) { "only an account can be the creator of a group" }
    }
}

/** Friends who see who has finished the small grid of the day (ADR-0140); [members] are in the order they joined. */
data class FriendGroup(
    val id: GroupId,
    val code: GroupCode,
    val name: GroupName,
    val members: List<GroupMember>,
    val memory: GroupMemory = GroupMemory(),
) {
    init {
        require(members.isNotEmpty()) { "a group has a member" }
        require(members.size <= MAX_MEMBERS) { "a group holds at most $MAX_MEMBERS members" }
        require(members.distinctBy { it.player }.size == members.size) { "a player has one line in a group" }
        require(members.count { it.isCreator } <= 1) { "a group has one creator at most" }
    }

    val isFull: Boolean get() = members.size == MAX_MEMBERS

    fun memberOf(player: GroupPlayer): GroupMember? = members.find { it.player == player }

    fun joinedBy(
        player: GroupPlayer,
        pseudonym: Pseudonym,
        now: Instant,
    ): FriendGroup =
        when (memberOf(player)) {
            null -> copy(members = members + member(player, pseudonym, now))
            else -> change(player) { it.copy(pseudonym = pseudonym) }
        }

    /** Self-leave: null once nobody is left. */
    fun without(memberId: GroupMemberId): FriendGroup? = keeping { it.id != memberId }

    /** The creator's removal also rotates the code, in the same write (ADR-0140 §2). */
    fun removedByCreator(memberId: GroupMemberId): FriendGroup? = without(memberId)?.withNewCode()

    fun withoutUnseenSince(cutoff: LocalDate): FriendGroup? = keeping { it.seenOn >= cutoff }

    fun withNewCode(): FriendGroup = copy(code = GroupCode.generate())

    fun seenBy(
        player: GroupPlayer,
        day: LocalDate,
    ): FriendGroup = change(player) { it.copy(seenOn = maxOf(it.seenOn, day)) }

    /** The first time of a day stays, and the group counts it once. Finishing counts as being seen that day (ADR-0140 retention). */
    fun finishedBy(
        player: GroupPlayer,
        day: LocalDate,
        time: FinishTime?,
    ): FriendGroup {
        val me = memberOf(player) ?: return this
        val told = change(player) { it.copy(seenOn = maxOf(it.seenOn, day), finishes = mapOf(day to time) + it.finishes) }
        return if (day in me.finishes) told else told.copy(memory = memory.finishedOn(day))
    }

    fun signedIn(
        guest: GroupPlayer.Guest,
        account: GroupPlayer.Account,
        pseudonym: Pseudonym,
    ): FriendGroup {
        val place = memberOf(guest) ?: return this
        if (memberOf(account) == null) return change(guest) { it.copy(player = account, pseudonym = pseudonym) }
        return copy(members = members - place).change(account) {
            it.copy(seenOn = maxOf(it.seenOn, place.seenOn), finishes = place.finishes + it.finishes)
        }
    }

    /** In the order of [members], so that it never tells who was faster. */
    fun finishers(
        day: LocalDate,
        readBy: GroupPlayer,
    ): List<GroupFinish> {
        val seesTimes = memberOf(readBy)?.finishes?.containsKey(day) == true
        return members.filter { day in it.finishes }.map { GroupFinish(it.id, it.finishes[day].takeIf { seesTimes }) }
    }

    private fun keeping(stays: (GroupMember) -> Boolean): FriendGroup? =
        members.filter(stays).takeIf { it.isNotEmpty() }?.let { copy(members = it) }

    private fun change(
        player: GroupPlayer,
        edit: (GroupMember) -> GroupMember,
    ): FriendGroup = copy(members = members.map { if (it.player == player) edit(it) else it })

    companion object {
        const val MAX_MEMBERS: Int = 20
        const val MAX_PER_PLAYER: Int = 10

        fun create(
            name: GroupName,
            creator: GroupPlayer.Account,
            pseudonym: Pseudonym,
            now: Instant,
        ): FriendGroup =
            FriendGroup(GroupId.generate(), GroupCode.generate(), name, listOf(member(creator, pseudonym, now).copy(isCreator = true)))

        private fun member(
            player: GroupPlayer,
            pseudonym: Pseudonym,
            now: Instant,
        ) = GroupMember(GroupMemberId.generate(), player, pseudonym, joinedAt = now, seenOn = LocalDate.ofInstant(now, ZoneOffset.UTC))
    }
}
