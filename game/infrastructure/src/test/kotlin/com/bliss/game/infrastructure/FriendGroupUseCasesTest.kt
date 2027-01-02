package com.bliss.game.infrastructure

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNull
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.GroupError
import com.bliss.game.application.usecases.GroupOutcome
import com.bliss.game.domain.FinishTime
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupFinish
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
    fun `a grid begun before midnight still counts for its day, and no other day does`() =
        runTest {
            val both = listOf(created(), created())
            now = now.plusSeconds(20)

            assertThat(groups.finish(anne, today, FinishTime(300))).isEqualTo(GroupOutcome.Done(2))
            both.forEach {
                assertThat(stored(it.id)!!.finishers(today, anne)).containsExactly(GroupFinish(it.idOf(anne), FinishTime(300)))
            }
            assertThat(groups.days()).containsExactly(today.plusDays(1), today)
            assertThat(groups.finish(anne, today.minusDays(1), null)).isEqualTo(refused(GroupError.DAY_CLOSED))
            assertThat(groups.finish(anne, today.plusDays(2), null)).isEqualTo(refused(GroupError.DAY_CLOSED))
        }

    @Test
    fun `a player without a group leaves no trace, and appears after joining and saying it again`() =
        runTest {
            val group = created()
            assertThat(groups.finish(bob, today, null)).isEqualTo(GroupOutcome.Done(0))

            assertThat(group.welcome(bob).finishers(today, bob)).isEmpty()
            groups.finish(bob, today, null)
            assertThat(stored(group.id)!!.finishers(today, anne)).containsExactly(GroupFinish(stored(group.id)!!.idOf(bob), null))
        }

    @Test
    fun `the group remembers, whoever leaves and whatever the cleanup forgets`() =
        runTest {
            val group = created().welcome(bob)
            groups.finish(bob, today, null)
            now = now.plus(Duration.ofDays(2))
            groups.finish(anne, today.plusDays(2), null)
            groups.finish(bob, today.plusDays(1), null)
            groups.finish(chloe, today.plusDays(2), null)
            val joined = group.welcome(chloe).id
            groups.finish(chloe, today.plusDays(2), null)
            groups.erase(bob)
            groups.sweep()

            val memory = stored(joined)!!.memory
            assertThat(memory.minisFinished to memory.daysInARow(groups.days().first())).isEqualTo(4 to 3)
            now = now.plus(Duration.ofDays(2))
            assertThat(memory.daysInARow(groups.days().first())).isEqualTo(0)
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

    @Test
    fun `finishing counts as a visit`() =
        runTest {
            val group = created().welcome(bob)
            now = now.plus(Duration.ofDays(5))

            assertThat(
                groups
                    .list(anne)
                    .single()
                    .memberOf(anne)
                    ?.seenOn,
            ).isEqualTo(today.plusDays(5))
            assertThat(stored(group.id)?.memberOf(bob)?.seenOn).isEqualTo(today)
            groups.finish(bob, today.plusDays(4), null)
            assertThat(stored(group.id)?.memberOf(bob)?.seenOn).isEqualTo(today.plusDays(5))
        }

    @Test
    fun `the sweep keeps today, yesterday and whoever came within twelve months`() =
        runTest {
            val group = created().welcome(bob)
            groups.finish(anne, today, null)
            now = now.plus(Duration.ofDays(1))
            groups.finish(anne, today.plusDays(1), null)
            groups.sweep()
            assertThat(stored(group.id)?.memberOf(anne)?.finishes?.size).isEqualTo(2)

            now = now.plus(Duration.ofDays(1))
            groups.sweep()
            assertThat(stored(group.id)?.memberOf(anne)?.finishes).isEqualTo(mapOf(today.plusDays(1) to null))

            now = Instant.parse("2028-01-02T12:00:00Z")
            groups.sweep()
            assertThat(stored(group.id)?.members?.size).isEqualTo(2)
            now = now.plus(Duration.ofDays(1))
            groups.sweep()
            assertThat(stored(group.id)?.members?.map { it.player }).isEqualTo(listOf(anne))
            now = now.plus(Duration.ofDays(1))
            groups.sweep()
            assertThat(stored(group.id)).isNull()
        }

    @Test
    fun `signing in, a new name and a deletion reach every group`() =
        runTest {
            val ids = listOf(created(), created(chloe)).onEach { it.welcome(bob) }.map { it.id }

            assertThat(groups.signIn(bob, chloe, Pseudonym("Chloé"))).isEqualTo(2)
            assertThat(ids.map { stored(it)?.memberOf(bob) }).containsExactly(null, null)
            assertThat(groups.renameAccount(chloe.userId, Pseudonym("Chloë"))).isEqualTo(2)
            assertThat(groups.list(chloe).map { it.memberOf(chloe)?.pseudonym }.toSet()).isEqualTo(setOf(Pseudonym("Chloë")))
            assertThat(groups.erase(chloe)).isEqualTo(2)
            assertThat(ids.map { stored(it)?.members?.size }).containsExactly(1, null)
        }
}
