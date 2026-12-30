package com.bliss.billing.infrastructure.nats

import assertk.assertThat
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.util.UUID

class UserDeletedPayloadTest {
    @Test
    fun `an event names the deleted account`() {
        assertThat(deletedAccount("""{"userId":"$ACCOUNT"}""".encodeToByteArray())).isEqualTo(UUID.fromString(ACCOUNT))
    }

    @Test
    fun `the error of an unreadable event does not name the account`() {
        val unreadable =
            listOf("""{"userId":"$ACCOUNT","deletedAt":""", """{"userId":"$ACCOUNT-"}""", """{"account":"$ACCOUNT"}""", ACCOUNT)
        for (payload in unreadable) {
            val error = assertThrows<IllegalArgumentException> { deletedAccount(payload.encodeToByteArray()) }
            assertThat(error.stackTraceToString()).doesNotContain(ACCOUNT)
        }
    }

    private companion object {
        const val ACCOUNT = "00000000-0000-7000-8000-000000000010"
    }
}
