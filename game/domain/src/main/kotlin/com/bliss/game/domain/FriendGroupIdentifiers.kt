package com.bliss.game.domain

import java.security.SecureRandom
import java.util.UUID

private const val GROUP_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
private const val GROUP_CODE_LENGTH = 10
private val GROUP_CODE_REGEX = Regex("^[$GROUP_CODE_ALPHABET]{$GROUP_CODE_LENGTH}$")

@JvmInline
value class GroupId(
    val value: UUID,
) {
    companion object {
        fun generate(): GroupId = GroupId(UUID.randomUUID())
    }
}

/** Known to the other members, unlike the account or the session behind it. */
@JvmInline
value class GroupMemberId(
    val value: UUID,
) {
    companion object {
        fun generate(): GroupMemberId = GroupMemberId(UUID.randomUUID())
    }
}

@JvmInline
value class GroupCode(
    val value: String,
) {
    init {
        require(GROUP_CODE_REGEX.matches(value)) { "GroupCode must match ${GROUP_CODE_REGEX.pattern}" }
    }

    override fun toString(): String = "GroupCode(***)"

    companion object {
        private val random = SecureRandom()

        fun generate(): GroupCode =
            GroupCode(String(CharArray(GROUP_CODE_LENGTH) { GROUP_CODE_ALPHABET[random.nextInt(GROUP_CODE_ALPHABET.length)] }))
    }
}

@JvmInline
value class GroupName private constructor(
    val value: String,
) {
    companion object {
        /** In code points, so that an emoji weighs the same here and in the browser. */
        const val MAX_LENGTH: Int = 40

        // Far past any name, tidying the text would only cost time.
        private const val MAX_RAW_LENGTH: Int = 1_000
        private val MARKS_AND_SPACES = Regex("[\\p{M} ]+")

        /** Throws [IllegalArgumentException] when nothing shows or the name is too long. */
        fun of(raw: String): GroupName {
            require(raw.length <= MAX_RAW_LENGTH) { "GroupName is too long" }
            val name = VisibleText.tidy(raw)
            require(name.replace(MARKS_AND_SPACES, "").isNotEmpty()) { "GroupName shows nothing" }
            require(name.codePointCount(0, name.length) <= MAX_LENGTH) { "GroupName holds at most $MAX_LENGTH characters" }
            return GroupName(name)
        }

        /** A name read back as it was written, whatever [of] has come to refuse since. */
        fun stored(value: String): GroupName = GroupName(value)
    }
}

// Far past any name, tidying the text would only cost time.
private const val PSEUDONYM_MAX_RAW_LENGTH: Int = 1_000

/** The name a guest gives to a group, where it stays long after the guest has closed the page. */
fun Pseudonym.Companion.tidied(raw: String): Pseudonym {
    require(raw.length <= PSEUDONYM_MAX_RAW_LENGTH) { "Pseudonym is too long" }
    return Pseudonym(VisibleText.tidy(raw))
}
