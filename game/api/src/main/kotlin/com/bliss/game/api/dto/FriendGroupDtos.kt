@file:OptIn(ExperimentalSerializationApi::class)

package com.bliss.game.api.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

@Serializable
data class GroupNameDto(
    val name: String,
)

@Serializable
data class ReadGroupInvitationRequestDto(
    val code: String,
)

@Serializable
data class GroupInvitationDto(
    val name: String,
    val full: Boolean,
)

@Serializable
data class JoinGroupRequestDto(
    val code: String,
    val pseudonym: String? = null,
)

@Serializable
data class SmallDailyFinishDto(
    val seconds: Int? = null,
)

@Serializable
data class GroupDto(
    val groupId: String,
    val name: String,
    val code: String,
    val yourMemberId: String,
    val members: List<GroupMemberDto>,
    val days: List<GroupDayDto>,
    val minisFinished: Int,
    val daysInARow: Int,
)

@Serializable
data class GroupMemberDto(
    val memberId: String,
    val pseudonym: String,
    val creator: Boolean,
)

@Serializable
data class GroupDayDto(
    val date: String,
    val finished: List<GroupFinishDto>,
)

@Serializable
data class GroupFinishDto(
    val memberId: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val seconds: Int? = null,
)
