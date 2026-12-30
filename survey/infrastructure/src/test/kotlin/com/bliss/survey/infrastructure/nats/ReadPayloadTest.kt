package com.bliss.survey.infrastructure.nats

import assertk.assertThat
import assertk.assertions.doesNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class ReadPayloadTest {
    @Test
    fun `the error of an unreadable event does not name the account`() {
        val unreadable =
            listOf(
                """{"userId":"$ACCOUNT","role":"player","changedAt":"now","deletedAt":""",
                """{"userId":"$ACCOUNT-","role":"player","changedAt":"2026-05-30T08:00:00Z"}""",
                """{"account":"$ACCOUNT"}""",
                ACCOUNT,
            ).map { it.encodeToByteArray() }

        for (read in listOf<(ByteArray) -> Any>(::deletedAccount, ::roleChange)) {
            for (data in unreadable) {
                val error = assertThrows<IllegalArgumentException> { read(data) }
                assertThat(error.stackTraceToString()).doesNotContain(ACCOUNT)
            }
        }
    }

    private companion object {
        const val ACCOUNT = "00000000-0000-7000-8000-000000000010"
    }
}
