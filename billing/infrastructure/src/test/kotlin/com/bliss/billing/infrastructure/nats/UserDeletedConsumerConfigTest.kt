package com.bliss.billing.infrastructure.nats

import assertk.assertThat
import assertk.assertions.isBetween
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import org.junit.jupiter.api.Test
import java.time.Duration

class UserDeletedConsumerConfigTest {
    private val delays = (1L until UserDeletedConsumerConfig.MAX_DELIVER).map(UserDeletedConsumerConfig::retryDelay)

    @Test
    fun `retries slow down and span a provider outage well inside the stream retention`() {
        assertThat(delays).isEqualTo(delays.sorted())
        assertThat(delays.reduce(Duration::plus)).isBetween(Duration.ofHours(12), Duration.ofDays(2))
    }

    @Test
    fun `the last attempt is dead-lettered without a long wait`() {
        assertThat(UserDeletedConsumerConfig.retryDelay(UserDeletedConsumerConfig.MAX_DELIVER)).isEqualTo(Duration.ofSeconds(10))
    }

    @Test
    fun `the durable has no deliver group`() {
        assertThat(UserDeletedConsumerConfig.consumerConfiguration().deliverGroup).isNull()
    }
}
