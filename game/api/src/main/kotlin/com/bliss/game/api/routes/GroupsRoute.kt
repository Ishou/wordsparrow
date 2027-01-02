package com.bliss.game.api.routes

import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.dto.GroupDto
import com.bliss.game.api.dto.GroupInvitationDto
import com.bliss.game.api.dto.GroupNameDto
import com.bliss.game.api.dto.JoinGroupRequestDto
import com.bliss.game.api.dto.ProblemDetails
import com.bliss.game.api.dto.ReadGroupInvitationRequestDto
import com.bliss.game.api.dto.SmallDailyFinishDto
import com.bliss.game.api.mapper.toDto
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.IdentityUnavailableException
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.GuestForgottenException
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.GroupError
import com.bliss.game.application.usecases.GroupOutcome
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.FinishTime
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupMemberId
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.tidied
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.request.ContentTransformationException
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.patch
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import kotlinx.serialization.json.Json
import java.time.DateTimeException
import java.time.LocalDate
import java.util.UUID

/** Groups of friends (ADR-0140). An account answers through its cookie, a guest through the id and the secret of their session. */
fun Route.groups(
    groups: FriendGroupUseCases,
    verifier: CookieVerifier,
    secrets: SessionSecrets,
) {
    suspend fun ApplicationCall.signedIn(): WhoAmI? = verifier.verifyOrThrow(request.cookies[CookieNames.SESSION])

    suspend fun ApplicationCall.account(): WhoAmI = signedIn() ?: throw Refusal(GroupProblem.UNKNOWN_CALLER)

    suspend fun ApplicationCall.signedInStill(): WhoAmI? = verifier.verifyFreshOrThrow(request.cookies[CookieNames.SESSION])

    suspend fun ApplicationCall.guest(joining: Boolean): GroupPlayer.Guest {
        val sessionId = reading { request.headers["X-Session-Id"]?.let(::SessionId) } ?: throw Refusal(GroupProblem.UNKNOWN_CALLER)
        val secret = reading { sessionSecret() } ?: throw Refusal(GroupProblem.UNKNOWN_CALLER)
        // Remembered only for somebody about to be a member, so that reading stores nothing.
        val accepted = if (joining) secrets.acceptsAndRemembers(sessionId, secret) else secrets.accepts(sessionId, secret)
        return if (accepted) GroupPlayer.Guest(sessionId) else throw Refusal(GroupProblem.WRONG_SECRET)
    }

    suspend fun ApplicationCall.player(): GroupPlayer = signedIn()?.player() ?: guest(joining = false)

    route("/v1/groups") {
        get {
            call.answering {
                val player = player()
                respond(groups.list(player).mapNotNull { it.toDto(player, groups.days()) })
            }
        }
        post {
            call.answering {
                val account = signedInStill() ?: throw Refusal(GroupProblem.UNKNOWN_CALLER)
                val name = reading { GroupName.of(receive<GroupNameDto>().name) }
                val group = groups.create(account.player(), account.displayName, name).orRefuse()
                respond(HttpStatusCode.Created, group.toDto(account.player(), groups.days())!!)
            }
        }
        post("invitation") {
            call.answering {
                val code = reading { GroupCode(receive<ReadGroupInvitationRequestDto>().code) }
                val group = groups.invitation(code) ?: throw Refusal(GroupProblem.NOT_FOUND)
                respond(GroupInvitationDto(group.name.value, group.isFull))
            }
        }
        post("join") {
            call.answering {
                val account = signedInStill()
                val request = reading { receive<JoinGroupRequestDto>() }
                val code = reading { GroupCode(request.code) }
                val name =
                    account?.displayName
                        ?: reading { Pseudonym.tidied(requireNotNull(request.pseudonym) { "a guest gives a name" }) }

                suspend fun joined(): GroupDto? {
                    val player = account?.player() ?: guest(joining = true)
                    return groups.join(player, name, code).orRefuse()?.toDto(player, groups.days())
                }
                // Looked up first, so that a wrong code stores nothing about the guest.
                groups.invitation(code) ?: throw Refusal(GroupProblem.NOT_FOUND)
                val group =
                    try {
                        joined()
                    } catch (_: GuestForgottenException) {
                        joined()
                    }
                respond(group ?: throw Refusal(GroupProblem.NOT_FOUND))
            }
        }
        patch("{groupId}") {
            call.answering {
                val account = account()
                val name = reading { GroupName.of(receive<GroupNameDto>().name) }
                groups.rename(account.player(), groupId(), name).orRefuse()
                respond(HttpStatusCode.NoContent)
            }
        }
        post("{groupId}/code") {
            call.answering {
                groups.changeCode(account().player(), groupId()).orRefuse()
                respond(HttpStatusCode.NoContent)
            }
        }
        delete("{groupId}/members/{memberId}") {
            call.answering {
                groups.remove(player(), groupId(), GroupMemberId(uuid("memberId"))).orRefuse()
                respond(HttpStatusCode.NoContent)
            }
        }
    }
    put("/v1/small-daily/{date}/finish") {
        call.answering {
            val player = player()
            val day = reading { LocalDate.parse(parameters["date"].orEmpty()) }
            val time = reading { receive<SmallDailyFinishDto>().seconds?.let(::FinishTime) }
            groups.finish(player, day, time).orRefuse()
            respond(HttpStatusCode.NoContent)
        }
    }
}

private fun WhoAmI.player() = GroupPlayer.Account(userId)

private fun ApplicationCall.uuid(name: String): UUID = reading { UUID.fromString(parameters[name].orEmpty()) }

private fun ApplicationCall.groupId() = GroupId(uuid("groupId"))

private fun <T> GroupOutcome<T>.orRefuse(): T =
    when (this) {
        is GroupOutcome.Done -> value
        is GroupOutcome.Refused ->
            throw Refusal(
                when (error) {
                    GroupError.NOT_FOUND -> GroupProblem.NOT_FOUND
                    GroupError.NOT_CREATOR -> GroupProblem.NOT_CREATOR
                    GroupError.FULL -> GroupProblem.FULL
                    GroupError.TOO_MANY -> GroupProblem.TOO_MANY
                    GroupError.DAY_CLOSED -> GroupProblem.DAY_CLOSED
                },
            )
    }

private enum class GroupProblem(
    val status: HttpStatusCode,
    val type: String,
    val title: String,
    val detail: String,
) {
    INVALID(HttpStatusCode.BadRequest, "invalid-group-request", "Requête invalide", "La requête est illisible ou incomplète."),
    DAY_CLOSED(HttpStatusCode.BadRequest, "small-daily-closed", "Jour fermé", "Seules les grilles d'aujourd'hui et d'hier comptent."),
    UNKNOWN_CALLER(HttpStatusCode.Unauthorized, "auth-required", "Joueur inconnu", "Connectez-vous, ou rejoignez un groupe d'abord."),
    WRONG_SECRET(HttpStatusCode.Forbidden, "session-secret-mismatch", "Session refusée", "Cette session appartient à un autre navigateur."),
    NOT_CREATOR(HttpStatusCode.Forbidden, "group-forbidden", "Action réservée", "Seul le créateur du groupe peut faire cela."),
    NOT_FOUND(HttpStatusCode.NotFound, "group-not-found", "Groupe introuvable", "Aucun de vos groupes ne correspond."),
    FULL(HttpStatusCode.Conflict, "group-full", "Groupe complet", "Ce groupe a déjà vingt membres."),
    TOO_MANY(HttpStatusCode.Conflict, "too-many-groups", "Trop de groupes", "Vous êtes déjà dans dix groupes."),
    NOBODY_KNOWS(HttpStatusCode.ServiceUnavailable, "identity-unavailable", "Compte injoignable", "Réessayez dans un instant."),
}

private class Refusal(
    val problem: GroupProblem,
) : RuntimeException(problem.type)

/** What the request says. Elsewhere, the same exceptions are faults of the server. */
private inline fun <T> reading(read: () -> T): T =
    try {
        read()
    } catch (_: IllegalArgumentException) {
        throw Refusal(GroupProblem.INVALID)
    } catch (_: DateTimeException) {
        throw Refusal(GroupProblem.INVALID)
    } catch (_: BadRequestException) {
        throw Refusal(GroupProblem.INVALID)
    } catch (_: ContentTransformationException) {
        throw Refusal(GroupProblem.INVALID)
    }

private suspend fun ApplicationCall.answering(answer: suspend ApplicationCall.() -> Unit) {
    val problem =
        try {
            return answer()
        } catch (refusal: Refusal) {
            refusal.problem
        } catch (_: AccountDeletedException) {
            GroupProblem.UNKNOWN_CALLER
        } catch (_: IdentityUnavailableException) {
            GroupProblem.NOBODY_KNOWS
        } catch (fault: IllegalArgumentException) {
            // Under its own name, the error page of the server would answer 400 and log nothing.
            throw IllegalStateException("groups.answer_failed", fault)
        }
    val body =
        ProblemDetails(
            "https://bliss.example/errors/${problem.type}",
            problem.title,
            problem.status.value,
            problem.detail,
            request.local.uri,
        )
    respondText(Json.encodeToString(ProblemDetails.serializer(), body), ContentType.parse("application/problem+json"), problem.status)
}
