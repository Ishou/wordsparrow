package com.bliss.game.api.mapper

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.game.api.REST_JSON
import com.bliss.game.api.dto.GroupDto
import com.bliss.game.domain.FinishTime
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

class GroupMapperTest {
    private val now = Instant.parse("2027-01-02T10:00:00Z")
    private val today = LocalDate.parse("2027-01-02")
    private val anne = GroupPlayer.Account(UserId("11111111-1111-1111-1111-111111111111"))
    private val bob = GroupPlayer.Guest(SessionId.unheld())
    private val group =
        FriendGroup
            .create(GroupName.of("Nous"), anne, Pseudonym("Anne"), now)
            .joinedBy(bob, Pseudonym("Bob"), now.plusSeconds(1))
            .finishedBy(anne, today, FinishTime(312))

    private fun FriendGroup.readBy(player: GroupPlayer) = REST_JSON.encodeToString(GroupDto.serializer(), toDto(player, listOf(today))!!)

    @Test
    fun `a member reads names, and a time only once they have finished`() {
        val (one, other) = group.members.map { it.id.value }
        val before =
            """{"groupId":"${group.id.value}","name":"Nous","code":"${group.code.value}","yourMemberId":"$other","members":[""" +
                """{"memberId":"$one","pseudonym":"Anne","creator":true},{"memberId":"$other","pseudonym":"Bob","creator":false}],""" +
                """"days":[{"date":"2027-01-02","finished":[{"memberId":"$one"}]}],"minisFinished":1,"daysInARow":1}"""

        assertThat(group.readBy(bob)).isEqualTo(before)
        assertThat(group.finishedBy(bob, today, null).readBy(bob))
            .isEqualTo(
                before
                    .replace("""{"memberId":"$one"}""", """{"memberId":"$one","seconds":312},{"memberId":"$other"}""")
                    .replace("\"minisFinished\":1", "\"minisFinished\":2"),
            )
    }

    @Test
    fun `a flame that is out reads 0, and the count stays`() {
        val later = group.toDto(bob, listOf(today.plusDays(2), today.plusDays(1)))!!

        assertThat(later.minisFinished to later.daysInARow).isEqualTo(1 to 0)
    }

    @Test
    fun `somebody else reads nothing`() {
        assertThat(group.toDto(GroupPlayer.Guest(SessionId.unheld()), listOf(today))).isNull()
    }
}
