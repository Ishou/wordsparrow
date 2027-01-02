package com.bliss.game.infrastructure

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.game.application.ports.FriendGroupRepository
import com.bliss.game.application.ports.TooManyGroupsException
import com.bliss.game.domain.FinishTime
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupMemory
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.UserId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What every store of groups does. */
abstract class FriendGroupRepositoryContract {
    protected abstract val repo: FriendGroupRepository

    /** A guest whose secret is remembered. */
    protected abstract suspend fun guest(): GroupPlayer.Guest

    protected val start: Instant = Instant.parse("2027-01-02T08:00:00Z")
    protected val today: LocalDate = LocalDate.parse("2027-01-02")

    protected fun account() = GroupPlayer.Account(UserId(UUID.randomUUID().toString()))

    protected suspend fun stored(
        creator: GroupPlayer.Account = account(),
        joinedAfter: Long = 0,
    ) = FriendGroup
        .create(GroupName.of("L’équipe 🎂"), creator, Pseudonym("Anne"), start.plusSeconds(joinedAfter))
        .also { repo.create(it) }

    private suspend fun FriendGroup.read() = repo.findByCode(code)

    @Test
    fun `a group comes back as it was stored`() =
        runBlocking<Unit> {
            val anne = account()
            val bob = guest()
            val group = stored(anne)
            val full =
                repo.mutate(group.id) {
                    it
                        .joinedBy(bob, Pseudonym("Bob"), start.plusSeconds(5))
                        .finishedBy(bob, today, null)
                        .finishedBy(anne, today, FinishTime(321))
                        .finishedBy(anne, today.plusDays(2), FinishTime(9))
                }

            assertThat(full!!.members.size).isEqualTo(2)
            assertThat(group.read()).isEqualTo(full)
            assertThat(repo.findByPlayer(bob)).containsExactly(full)
        }

    @Test
    fun `a change to one member leaves the others and their days`() =
        runBlocking<Unit> {
            val anne = account()
            val bob = guest()
            val chloe = account()
            val group = stored(anne)
            repo.mutate(group.id) { it.joinedBy(bob, Pseudonym("Bob"), start.plusSeconds(5)).finishedBy(bob, today, FinishTime(7)) }

            val changed =
                repo.mutate(group.id) { it.signedIn(bob, chloe, Pseudonym("Chloé")).withNewCode().copy(name = GroupName.of("Nous")) }

            assertThat(changed!!.read()).isEqualTo(changed)
            assertThat(changed.memberOf(chloe)?.finishes).isEqualTo(mapOf(today to FinishTime(7)))
            assertThat(group.read()).isNull()
            assertThat(repo.findByPlayer(bob)).isEmpty()
        }

    @Test
    fun `a group ends with null, and an unknown one is not made`() =
        runBlocking<Unit> {
            val anne = account()
            val group = stored(anne)

            assertThat(repo.mutate(group.id) { null }).isNull()
            assertThat(repo.findByPlayer(anne)).isEmpty()
            assertThat(repo.mutate(GroupId.generate()) { group }).isNull()
            assertThat(repo.findByCode(GroupCode.generate())).isNull()
        }

    @Test
    fun `groups come in the order in which the player joined them`() =
        runBlocking<Unit> {
            val anne = account()
            val (second, first) = listOf(stored(anne, 60), stored(anne, 30))

            assertThat(repo.findByPlayer(anne).map { it.id }).containsExactly(first.id, second.id)
        }

    @Test
    fun `however many requests come at once, a player has ten groups at most`() =
        runBlocking<Unit> {
            val anne = account()

            val done = List(14) { async(Dispatchers.Default) { runCatching { stored(anne) } } }.awaitAll()

            assertThat(done.count { it.isSuccess }).isEqualTo(10)
            assertThat(done.mapNotNull { it.exceptionOrNull()?.javaClass }.toSet()).isEqualTo(setOf(TooManyGroupsException::class.java))
            assertThat(repo.mutate(repo.findByPlayer(anne).first().id) { it.withNewCode() }?.members?.size).isEqualTo(1)
        }

    @Test
    fun `however many join at once, a group holds twenty members`() =
        runBlocking<Unit> {
            val group = stored()

            suspend fun join(guest: GroupPlayer) =
                repo.mutate(group.id) { if (it.isFull) it else it.joinedBy(guest, Pseudonym("Ami"), start) }
            List(30) { guest() }.map { async(Dispatchers.Default) { join(it) } }.awaitAll()

            assertThat(group.read()?.members?.size).isEqualTo(20)
        }

    @Test
    fun `however many finish at once, each member counts once`() =
        runBlocking<Unit> {
            val group = stored()
            val guests = List(12) { guest() }
            repo.mutate(group.id) { guests.fold(it) { so, guest -> so.joinedBy(guest, Pseudonym("Ami"), start) } }

            (guests + guests)
                .map {
                    async(
                        Dispatchers.Default,
                    ) { repo.mutate(group.id) { so -> so.finishedBy(it, today, null) } }
                }.awaitAll()

            assertThat(group.read()?.memory).isEqualTo(GroupMemory(minisFinished = 12, lastDay = today, run = 1))
        }

    @Test
    fun `signing in may pass the limit, so that no group is lost`() =
        runBlocking<Unit> {
            val anne = account()
            val bob = guest()
            val eleventh = stored()
            repeat(10) { stored(anne) }
            repo.mutate(eleventh.id) { it.joinedBy(bob, Pseudonym("Bob"), start.plusSeconds(5)) }

            repo.mutate(eleventh.id) { it.signedIn(bob, anne, Pseudonym("Anne")) }

            assertThat(repo.findByPlayer(anne).size).isEqualTo(11)
        }

    @Test
    fun `it finds who has not come and forgets old days`() =
        runBlocking<Unit> {
            val anne = account()
            val group = stored(anne)
            val days = listOf(today, today.minusDays(1), today.minusDays(2))
            repo.mutate(group.id) { days.fold(it) { so, day -> so.finishedBy(anne, day, null) } }

            assertThat(group.id in repo.findUnseen(today)).isEqualTo(false)
            assertThat(group.id in repo.findUnseen(today.plusDays(1))).isEqualTo(true)
            assertThat(repo.forgetFinishes(today.minusDays(1))).isEqualTo(1)
            assertThat(
                group
                    .read()
                    ?.memberOf(anne)
                    ?.finishes
                    ?.keys,
            ).isEqualTo(days.take(2).toSet())
        }

    @Test
    fun `an edit that fails changes nothing`() =
        runBlocking<Unit> {
            val group = stored()

            assertFailure { repo.mutate(group.id) { it.copy(members = emptyList()) } }.isInstanceOf(IllegalArgumentException::class)
            assertThat(group.read()).isEqualTo(group)
        }
}
