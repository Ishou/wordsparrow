package com.bliss.game.domain

import assertk.assertThat
import assertk.assertions.isEqualTo
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class GroupMemoryTest {
    private val start: Instant = Instant.parse("2027-01-02T08:00:00Z")
    private val today: LocalDate = LocalDate.parse("2027-01-02")
    private val anne = GroupPlayer.Account(UserId(UUID.randomUUID().toString()))
    private val chloe = GroupPlayer.Account(UserId(UUID.randomUUID().toString()))
    private val bob = GroupPlayer.Guest(SessionId.unheld())
    private val friends = listOf(anne, bob, chloe)
    private val group =
        friends.drop(1).fold(FriendGroup.create(GroupName.of("Nous"), anne, Pseudonym("Anne"), start)) { so, friend ->
            so.joinedBy(friend, Pseudonym("Ami"), start)
        }

    private fun FriendGroup.finished(
        vararg daysAgo: Long,
        by: GroupPlayer = anne,
    ) = daysAgo.fold(this) { so, ago -> so.finishedBy(by, today.minusDays(ago), null) }

    private fun FriendGroup.reads() = memory.minisFinished to memory.daysInARow(today)

    @Test
    fun `a new group has nothing to remember`() {
        assertThat(group.reads()).isEqualTo(0 to 0)
    }

    @Test
    fun `any member keeps the run, and each finish counts`() {
        val played = group.finished(2, by = anne).finished(1, by = bob).finished(1, 0, by = chloe)

        assertThat(played.reads()).isEqualTo(4 to 3)
    }

    @Test
    fun `the run is alive until the end of the day after, and the count stays`() {
        val yesterday = group.finished(3, 2, 1)

        assertThat(yesterday.reads()).isEqualTo(3 to 3)
        assertThat(yesterday.memory.daysInARow(today.plusDays(1))).isEqualTo(0)
        assertThat(yesterday.memory.minisFinished).isEqualTo(3)
    }

    @Test
    fun `yesterday's grid mends the run, even once today's is finished`() {
        val gap = group.finished(4, 3, 2, 0)

        assertThat(gap.reads()).isEqualTo(4 to 1)
        assertThat(gap.finished(1, by = bob).reads()).isEqualTo(5 to 5)
        assertThat(group.finished(3, 0, 1).reads()).isEqualTo(3 to 2)
    }

    @Test
    fun `the same day of the same member counts once`() {
        val twice = group.finished(0).finished(0)
        val merged = group.finished(0, by = bob).signedIn(bob, chloe, Pseudonym("Chloé"))

        assertThat(twice.reads()).isEqualTo(1 to 1)
        assertThat(merged.finished(0, by = chloe).reads()).isEqualTo(1 to 1)
    }

    @Test
    fun `whoever leaves takes nothing away, and a stranger adds nothing`() {
        val played = group.finished(1, 0, by = bob)
        val left = played.without(played.memberOf(bob)!!.id)!!

        assertThat(left.reads()).isEqualTo(2 to 2)
        assertThat(left.finished(0, by = bob)).isEqualTo(left)
    }

    @Test
    fun `it agrees with a list of every day, whatever the order of finishes`() =
        runBlocking<Unit> {
            val finish = Arb.bind(Arb.int(0..3), Arb.boolean(), Arb.int(friends.indices)) { later, late, who -> Triple(later, late, who) }
            checkAll(2_000, Arb.list(finish, 0..25)) { finishes ->
                var now = today
                var told = group
                val all = mutableSetOf<Pair<GroupPlayer, LocalDate>>()
                for ((later, late, who) in finishes) {
                    now = now.plusDays(later.toLong())
                    val day = if (late) now.minusDays(1) else now
                    told = told.finishedBy(friends[who], day, null)
                    all += friends[who] to day

                    val days = all.map { it.second }.toSet()
                    val last = listOf(now, now.minusDays(1)).firstOrNull { it in days }
                    val inARow = last?.let { from -> generateSequence(from) { it.minusDays(1) }.takeWhile { it in days }.count() } ?: 0
                    assertThat(told.memory.minisFinished to told.memory.daysInARow(now)).isEqualTo(all.size to inARow)
                    assertThat(told.memory.daysInARow(now.plusDays(2))).isEqualTo(0)
                }
            }
        }
}
