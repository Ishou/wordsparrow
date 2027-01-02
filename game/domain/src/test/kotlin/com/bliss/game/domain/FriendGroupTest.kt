package com.bliss.game.domain

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.extracting
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class FriendGroupTest {
    private val start: Instant = Instant.parse("2027-01-02T08:00:00Z")
    private val today: LocalDate = LocalDate.parse("2027-01-02")
    private val yesterday: LocalDate = today.minusDays(1)

    private val anne = account()
    private val bob = guest()
    private val chloe = account()
    private val group = FriendGroup.create(GroupName.of("Les cousins"), anne, Pseudonym("Anne"), start)

    private fun account() = GroupPlayer.Account(UserId(UUID.randomUUID().toString()))

    private fun guest() = GroupPlayer.Guest(SessionId.unheld())

    private fun FriendGroup.with(
        player: GroupPlayer,
        name: String,
        minutes: Long = 1,
    ): FriendGroup = joinedBy(player, Pseudonym(name), start.plusSeconds(60 * minutes))

    private fun FriendGroup.names() = members.map { it.pseudonym.value }

    private fun FriendGroup.idOf(player: GroupPlayer) = memberOf(player)!!.id

    @Test
    fun `its first member is its creator`() {
        assertThat(group.members.single().isCreator).isTrue()
        assertThat(group.memberOf(anne)?.seenOn).isEqualTo(today)
    }

    @Test
    fun `members keep the order in which they joined`() {
        assertThat(group.with(bob, "Bob").with(chloe, "Chloé", 2).names()).containsExactly("Anne", "Bob", "Chloé")
    }

    @Test
    fun `joining twice keeps one line and takes the current name`() {
        val twice = group.with(bob, "Bob").with(chloe, "Chloé", 2).with(bob, "Bobby", 3)

        assertThat(twice.names()).containsExactly("Anne", "Bobby", "Chloé")
        assertThat(twice.idOf(bob)).isEqualTo(twice.members[1].id)
    }

    @Test
    fun `a group holds twenty members, who may still join again`() {
        val full = (2..20).fold(group) { so, n -> so.with(guest(), "Ami $n", n.toLong()) }

        assertThat(full.isFull).isTrue()
        assertThat(full.with(anne, "Anna").names().first()).isEqualTo("Anna")
        assertFailure { full.with(guest(), "Ami 21") }.isInstanceOf(IllegalArgumentException::class)
    }

    @Test
    fun `without its creator a group goes on, and nobody is given the role`() {
        val left = group.with(bob, "Bob").with(chloe, "Chloé", 2).let { it.without(it.idOf(anne)) }!!

        assertThat(left.names()).containsExactly("Bob", "Chloé")
        assertThat(left.members.any { it.isCreator }).isFalse()
        assertThat(left.without(left.idOf(chloe))?.names()).isEqualTo(listOf("Bob"))
    }

    @Test
    fun `a group has one creator at most, and it is an account`() {
        val both = group.with(chloe, "Chloé").with(bob, "Bob", 2).members

        for (second in both.drop(1)) {
            assertFailure { group.copy(members = listOf(both.first(), second.copy(isCreator = true))) }
                .isInstanceOf(IllegalArgumentException::class)
        }
    }

    @Test
    fun `the last member to leave ends the group`() {
        assertThat(group.without(group.idOf(anne))).isNull()
    }

    @Test
    fun `a new code replaces the former one`() {
        assertThat(group.withNewCode().code).isNotEqualTo(group.code)
    }

    @Test
    fun `the creator's removal also rotates the code, unlike a self-leave`() {
        val withBob = group.with(bob, "Bob")

        val removed = withBob.removedByCreator(withBob.idOf(bob))!!
        assertThat(removed.names()).containsExactly("Anne")
        assertThat(removed.code).isNotEqualTo(withBob.code)

        val left = withBob.without(withBob.idOf(bob))!!
        assertThat(left.names()).containsExactly("Anne")
        assertThat(left.code).isEqualTo(withBob.code)
    }

    @Test
    fun `times show only to somebody who has finished the same day`() {
        val played =
            group
                .with(bob, "Bob")
                .with(chloe, "Chloé", 2)
                .finishedBy(chloe, today, FinishTime(200))
                .finishedBy(bob, today, null)
                .finishedBy(anne, yesterday, FinishTime(300))

        assertThat(played.finishers(today, readBy = anne)).containsExactly(
            GroupFinish(played.idOf(bob), null),
            GroupFinish(played.idOf(chloe), null),
        )
        assertThat(played.finishers(today, readBy = bob)).containsExactly(
            GroupFinish(played.idOf(bob), null),
            GroupFinish(played.idOf(chloe), FinishTime(200)),
        )
        assertThat(played.finishers(yesterday, readBy = chloe)).containsExactly(GroupFinish(played.idOf(anne), null))
    }

    @Test
    fun `the first time of a day stays`() {
        val twice = group.finishedBy(anne, today, null).finishedBy(anne, today, FinishTime(10))

        assertThat(twice.finishers(today, readBy = anne)).containsExactly(GroupFinish(group.idOf(anne), null))
    }

    @Test
    fun `a time is between a second and a hundred hours`() {
        assertFailure { FinishTime(0) }.isInstanceOf(IllegalArgumentException::class)
        assertFailure { FinishTime(360_000) }.isInstanceOf(IllegalArgumentException::class)
    }

    @Test
    fun `at sign-in the guest's place passes to the account`() {
        val signedIn = group.with(bob, "Bob").finishedBy(bob, today, FinishTime(90)).signedIn(bob, chloe, Pseudonym("Chloé"))

        assertThat(signedIn.memberOf(bob)).isNull()
        assertThat(signedIn.names()).containsExactly("Anne", "Chloé")
        assertThat(signedIn.finishers(today, readBy = chloe)).extracting { it.time }.containsExactly(FinishTime(90))
    }

    @Test
    fun `a guest whose account is there already becomes one with it`() {
        val before =
            group
                .with(bob, "Bob")
                .with(chloe, "Chloé", 2)
                .finishedBy(bob, yesterday, FinishTime(90))
                .finishedBy(bob, today, FinishTime(80))
                .finishedBy(chloe, today, FinishTime(70))
                .seenBy(bob, today.plusDays(3))
        val one = before.signedIn(bob, chloe, Pseudonym("Chloé"))

        assertThat(one.names()).containsExactly("Anne", "Chloé")
        assertThat(one.idOf(chloe)).isEqualTo(before.idOf(chloe))
        assertThat(one.memberOf(chloe)?.seenOn).isEqualTo(today.plusDays(3))
        assertThat(one.memberOf(chloe)?.finishes).isNotNull().isEqualTo(mapOf(today to FinishTime(70), yesterday to FinishTime(90)))
    }

    @Test
    fun `the creator keeps the role when a guest of theirs is joined to them`() {
        val one = group.with(bob, "Bob").signedIn(bob, anne, Pseudonym("Anne"))

        assertThat(one.members.single().isCreator).isTrue()
    }

    @Test
    fun `a member is seen on the latest day only`() {
        val later = today.plusDays(4)

        assertThat(
            group
                .seenBy(anne, later)
                .seenBy(anne, today)
                .memberOf(anne)
                ?.seenOn,
        ).isEqualTo(later)
    }

    @Test
    fun `members unseen for long go, and the group with the last of them`() {
        val group = group.with(bob, "Bob").seenBy(bob, today.plusDays(10))

        assertThat(group.withoutUnseenSince(today)?.names()).isEqualTo(listOf("Anne", "Bob"))
        assertThat(group.withoutUnseenSince(today.plusDays(1))?.names()).isEqualTo(listOf("Bob"))
        assertThat(group.withoutUnseenSince(today.plusDays(11))).isNull()
    }

    @Test
    fun `finishing a grid counts as being seen that day, even without opening the group`() {
        val finishedOnly = group.finishedBy(anne, today.plusDays(10), FinishTime(200))

        assertThat(finishedOnly.memberOf(anne)?.seenOn).isEqualTo(today.plusDays(10))
        assertThat(finishedOnly.withoutUnseenSince(today.plusDays(10))?.names()).isEqualTo(listOf("Anne"))
    }
}
