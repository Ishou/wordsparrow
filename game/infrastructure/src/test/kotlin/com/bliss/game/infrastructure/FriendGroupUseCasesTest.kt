package com.bliss.game.infrastructure

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNull
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.GroupError
import com.bliss.game.application.usecases.GroupOutcome
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class FriendGroupUseCasesTest {
    private var now = Instant.parse("2027-01-02T23:59:50Z")
    private val today = LocalDate.parse("2027-01-02")
    private val repo = InMemoryFriendGroupRepository()
    private val groups =
        FriendGroupUseCases(
            repo,
            object : Clock {
                override fun now() = now
            },
        )

    private val anne = account()
    private val chloe = account()
    private val bob = GroupPlayer.Guest(SessionId.unheld())
    private val name = GroupName.of("Les cousins")

    private fun account() = GroupPlayer.Account(UserId(UUID.randomUUID().toString()))

    private suspend fun created(by: GroupPlayer.Account = anne) = groups.create(by, Pseudonym("Anne"), name).group()

    private suspend fun FriendGroup.welcome(
        player: GroupPlayer,
        named: String = "Bob",
    ) = groups.join(player, Pseudonym(named), code).group()

    private fun GroupOutcome<FriendGroup?>.group() = (this as GroupOutcome.Done).value!!

    private fun refused(error: GroupError) = GroupOutcome.Refused(error)

    private suspend fun stored(id: GroupId) = repo.mutate(id) { it }

    private fun FriendGroup.idOf(player: GroupPlayer) = memberOf(player)!!.id

    @Test
    fun `a code lets in, twice without harm, and another code does not`() =
        runTest {
            val group = created()

            assertThat(group.welcome(bob).members.size).isEqualTo(2)
            assertThat(group.welcome(bob, "Bobby").members.map { it.pseudonym.value }).containsExactly("Anne", "Bobby")
            assertThat(groups.join(chloe, Pseudonym("Chloé"), GroupCode.generate())).isEqualTo(refused(GroupError.NOT_FOUND))
            assertThat(groups.invitation(group.code)?.name).isEqualTo(name)
        }

    @Test
    fun `a full group takes nobody, but still knows its members`() =
        runTest {
            val group = created()
            repeat(19) { group.welcome(GroupPlayer.Guest(SessionId.unheld())) }

            assertThat(groups.join(bob, Pseudonym("Bob"), group.code)).isEqualTo(refused(GroupError.FULL))
            assertThat(group.welcome(anne, "Anna").members.size).isEqualTo(20)
        }

    @Test
    fun `a player has ten groups at most, joined or created`() =
        runTest {
            val other = created(chloe)
            repeat(10) { created() }

            assertThat(groups.create(anne, Pseudonym("Anne"), name)).isEqualTo(refused(GroupError.TOO_MANY))
            assertThat(groups.join(anne, Pseudonym("Anne"), other.code)).isEqualTo(refused(GroupError.TOO_MANY))
        }

    @Test
    fun `only the creator renames, changes the code and removes`() =
        runTest {
            val group = created().welcome(bob)
            val new = GroupName.of("Les cousines")

            assertThat(groups.rename(bob, group.id, new)).isEqualTo(refused(GroupError.NOT_CREATOR))
            assertThat(groups.changeCode(bob, group.id)).isEqualTo(refused(GroupError.NOT_CREATOR))
            assertThat(groups.remove(bob, group.id, group.idOf(anne))).isEqualTo(refused(GroupError.NOT_CREATOR))
            assertThat(stored(group.id)).isEqualTo(group)
            assertThat(groups.rename(anne, group.id, new).group().name).isEqualTo(new)
            assertThat(groups.changeCode(anne, group.id).group().code).isNotEqualTo(group.code)
        }

    @Test
    fun `a stranger learns nothing`() =
        runTest {
            val group = created()

            assertThat(groups.rename(chloe, group.id, name)).isEqualTo(refused(GroupError.NOT_FOUND))
            assertThat(groups.changeCode(chloe, group.id)).isEqualTo(refused(GroupError.NOT_FOUND))
            assertThat(groups.remove(chloe, group.id, group.idOf(anne))).isEqualTo(refused(GroupError.NOT_FOUND))
            assertThat(groups.rename(anne, GroupId.generate(), name)).isEqualTo(refused(GroupError.NOT_FOUND))
        }

    @Test
    fun `removing a member changes the code, even once they have left`() =
        runTest {
            val group = created().welcome(bob)
            val removed = groups.remove(anne, group.id, group.idOf(bob)).group()

            assertThat(removed.memberOf(bob)).isNull()
            assertThat(removed.code).isNotEqualTo(group.code)
            assertThat(groups.join(bob, Pseudonym("Bob"), group.code)).isEqualTo(refused(GroupError.NOT_FOUND))
            assertThat(groups.remove(anne, group.id, group.idOf(bob)).group().code).isNotEqualTo(removed.code)
        }

    @Test
    fun `leaving keeps the code, and the last one out ends the group`() =
        runTest {
            val group = created().welcome(bob)

            assertThat(groups.remove(anne, group.id, group.idOf(anne)).group().code).isEqualTo(group.code)
            assertThat(groups.remove(bob, group.id, group.idOf(bob))).isEqualTo(GroupOutcome.Done(null))
            assertThat(groups.invitation(group.code)).isNull()
        }

    @Test
    fun `once the creator has left, nobody has the role, and the others can still leave`() =
        runTest {
            val group = created().welcome(chloe).welcome(bob)
            groups.remove(anne, group.id, group.idOf(anne))

            assertThat(groups.changeCode(chloe, group.id)).isEqualTo(refused(GroupError.NOT_CREATOR))
            assertThat(
                groups
                    .join(anne, Pseudonym("Anne"), group.code)
                    .group()
                    .members
                    .any { it.isCreator },
            ).isEqualTo(false)
            assertThat(
                groups
                    .remove(chloe, group.id, group.idOf(chloe))
                    .group()
                    .members.size,
            ).isEqualTo(2)
        }

    @Test
    fun `reading counts as a visit`() =
        runTest {
            created()
            now = now.plus(Duration.ofDays(5))

            assertThat(
                groups
                    .list(anne)
                    .single()
                    .memberOf(anne)
                    ?.seenOn,
            ).isEqualTo(today.plusDays(5))
        }
}
