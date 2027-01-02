package com.bliss.game.api.mapper

import com.bliss.game.api.dto.GroupDayDto
import com.bliss.game.api.dto.GroupDto
import com.bliss.game.api.dto.GroupFinishDto
import com.bliss.game.api.dto.GroupMemberDto
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupPlayer
import java.time.LocalDate

/** The group as [reader] may see it, [days] being today and the day before; null when they are not a member. */
fun FriendGroup.toDto(
    reader: GroupPlayer,
    days: List<LocalDate>,
): GroupDto? {
    val me = memberOf(reader) ?: return null
    return GroupDto(
        groupId = id.value.toString(),
        name = name.value,
        code = code.value,
        yourMemberId = me.id.value.toString(),
        members = members.map { GroupMemberDto(it.id.value.toString(), it.pseudonym.value, it.isCreator) },
        days =
            days.map { day ->
                GroupDayDto("$day", finishers(day, reader).map { GroupFinishDto(it.memberId.value.toString(), it.time?.seconds) })
            },
        minisFinished = memory.minisFinished,
        daysInARow = memory.daysInARow(days.first()),
    )
}
