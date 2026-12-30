package com.bliss.survey.infrastructure.nats

/** A parser's error quotes the payload, which names an account; only its kind goes on to the logs. */
internal inline fun <T> readPayload(read: () -> T): T =
    try {
        read()
    } catch (e: RuntimeException) {
        throw IllegalArgumentException("unreadable payload: ${e::class.simpleName}")
    }
