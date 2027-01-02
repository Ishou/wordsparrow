package com.bliss.grid.api.routes

import com.bliss.grid.api.auth.ADMIN_SIGNALEMENTS_CAPABILITY
import com.bliss.grid.api.auth.UserIdKey
import com.bliss.grid.api.auth.requireCapability
import com.bliss.grid.api.dto.BlocklistPreviewDto
import com.bliss.grid.api.dto.BlocklistWordRequestDto
import com.bliss.grid.api.dto.CorrectionAcceptedDto
import com.bliss.grid.api.dto.CorrectionPreviewDto
import com.bliss.grid.api.dto.CorrectionProgressDto
import com.bliss.grid.api.dto.CorrectionRequestDto
import com.bliss.grid.api.dto.CorrectionReverseRequestDto
import com.bliss.grid.api.dto.CorrectionReverseResultDto
import com.bliss.grid.api.dto.ProblemDetails
import com.bliss.grid.api.dto.WordClueItemDto
import com.bliss.grid.api.dto.WordCluesResultDto
import com.bliss.grid.application.correction.BlocklistPreviewQuery
import com.bliss.grid.application.correction.ClueWord
import com.bliss.grid.application.correction.CorrectClueInGridUseCase
import com.bliss.grid.application.correction.CorrectionPreviewQuery
import com.bliss.grid.application.correction.CorrectionProgress
import com.bliss.grid.application.correction.CorrectionRepository
import com.bliss.grid.application.correction.ListWordCluesUseCase
import com.bliss.grid.application.correction.RecordCorrectionUseCase
import com.bliss.grid.domain.correction.ClueCorrection
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receive
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import java.util.UUID

private const val MAX_CLUE_TEXT = 512
private const val MAX_WORD_TEXT = 64

private const val INVALID_CORRECTION_TYPE = "https://bliss.example/errors/invalid-correction"
private const val INVALID_CORRECTION_ID_TYPE = "https://bliss.example/errors/invalid-correction-id"
private const val LAST_CLUE_FORBIDDEN_TYPE = "https://bliss.example/errors/last-clue-forbidden"
private const val CORRECTION_NOT_FOUND_TYPE = "https://bliss.example/errors/correction-not-found"
private const val CLUE_NOT_ON_PUZZLE_TYPE = "https://bliss.example/errors/clue-not-on-puzzle"
private const val CLUE_ON_SEVERAL_WORDS_TYPE = "https://bliss.example/errors/clue-on-several-words"
private const val CLUE_ALREADY_CORRECTED_TYPE = "https://bliss.example/errors/clue-already-corrected"
private const val INVALID_BLOCKLIST_TYPE = "https://bliss.example/errors/invalid-blocklist"
private const val WORD_NOT_FOUND_TYPE = "https://bliss.example/errors/word-not-found"

// explicitNulls keeps required-nullable gridsMatched present on the wire (ADR-0003 §6).
private val correctionJson =
    Json {
        prettyPrint = false
        explicitNulls = true
        encodeDefaults = true
    }

/** Maintainer clue-correction routes (ADR-0108), gated by the `admin:signalements` capability. */
fun Route.corrections(
    recordCorrection: RecordCorrectionUseCase,
    correctionRepository: CorrectionRepository,
    correctInGrid: CorrectClueInGridUseCase,
) {
    post("/v1/corrections") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@post
        val createdBy = call.attributes.getOrNull(UserIdKey) ?: return@post

        val request =
            try {
                call.receive<CorrectionRequestDto>()
            } catch (_: SerializationException) {
                return@post call.respondCorrectionProblem(
                    HttpStatusCode.BadRequest,
                    INVALID_CORRECTION_TYPE,
                    "Invalid correction",
                    "Le corps de la requete est mal forme.",
                )
            }

        val correction =
            request.toClueCorrection()
                ?: return@post call.respondCorrectionProblem(
                    HttpStatusCode.BadRequest,
                    INVALID_CORRECTION_TYPE,
                    "Invalid correction",
                    "La correction est invalide.",
                )

        val puzzleId = request.puzzleId?.takeIf { correction.kind == ClueCorrection.Kind.REPLACE && correction.wordText == null }
        val result =
            if (puzzleId == null) {
                recordCorrection.execute(correction, createdBy)
            } else {
                val inGrid =
                    correctInGrid.record(
                        UUID.fromString(puzzleId),
                        request.oldClueText,
                        requireNotNull(request.newClueText),
                        createdBy,
                    )
                when (inGrid) {
                    is CorrectClueInGridUseCase.Result.Done -> inGrid.value
                    is CorrectClueInGridUseCase.Result.Refused -> return@post call.respondClueWordUnknown(inGrid.reason)
                }
            }
        when (result) {
            is RecordCorrectionUseCase.Result.Recorded ->
                call.respondText(
                    text =
                        correctionJson.encodeToString(
                            CorrectionAcceptedDto.serializer(),
                            CorrectionAcceptedDto(result.correctionId.toString(), "pending"),
                        ),
                    contentType = ContentType.Application.Json,
                    status = HttpStatusCode.Accepted,
                )
            RecordCorrectionUseCase.Result.LastClueForbidden ->
                call.respondCorrectionProblem(
                    HttpStatusCode.Conflict,
                    LAST_CLUE_FORBIDDEN_TYPE,
                    "Last clue forbidden",
                    "Cette definition est la seule du mot. Remplace le texte ou blackliste le mot.",
                )
        }
    }

    get("/v1/corrections/{correctionId}") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get

        val id =
            runCatching { UUID.fromString(call.parameters["correctionId"]) }.getOrNull()
                ?: return@get call.respondCorrectionProblem(
                    HttpStatusCode.BadRequest,
                    INVALID_CORRECTION_ID_TYPE,
                    "Invalid correction id",
                    "L'identifiant de correction n'est pas un UUID valide.",
                )

        val progress =
            correctionRepository.progress(id)
                ?: return@get call.respondCorrectionProblem(
                    HttpStatusCode.NotFound,
                    CORRECTION_NOT_FOUND_TYPE,
                    "Correction not found",
                    "Aucune correction avec cet identifiant.",
                )

        call.respondText(
            text = correctionJson.encodeToString(CorrectionProgressDto.serializer(), progress.toDto()),
            contentType = ContentType.Application.Json,
            status = HttpStatusCode.OK,
        )
    }
}

/**
 * Maintainer-gated read of a word's full clue set for the alternate-definition picker (ADR-0108 amendment).
 * An ungated clue->answer read would be a cheat oracle (ADR-0076), hence the same gate as `POST /v1/corrections`.
 */
fun Route.wordClues(listWordClues: ListWordCluesUseCase) {
    get("/v1/words/{word}/clues") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get

        val word = call.parameters["word"].orEmpty()
        val clues =
            listWordClues.execute(word)
                ?: return@get call.respondCorrectionProblem(
                    HttpStatusCode.NotFound,
                    WORD_NOT_FOUND_TYPE,
                    "Word not found",
                    "Aucun mot avec cette surface dans le corpus.",
                )

        val result = WordCluesResultDto(clues.map { WordClueItemDto(it.text, it.theme) })
        call.respondText(
            text = correctionJson.encodeToString(WordCluesResultDto.serializer(), result),
            contentType = ContentType.Application.Json,
            status = HttpStatusCode.OK,
        )
    }
}

/** Destructive blocklist-word routes (ADR-0110), gated by `admin:signalements`; ride grid's existing credentialed CORS (ADR-0077). */
fun Route.blocklistCorrections(
    recordCorrection: RecordCorrectionUseCase,
    blocklistPreview: BlocklistPreviewQuery,
) {
    post("/v1/corrections/blocklist-word") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@post
        val createdBy = call.attributes.getOrNull(UserIdKey) ?: return@post

        val request =
            try {
                call.receive<BlocklistWordRequestDto>()
            } catch (_: SerializationException) {
                return@post call.respondCorrectionProblem(
                    HttpStatusCode.BadRequest,
                    INVALID_BLOCKLIST_TYPE,
                    "Invalid blocklist",
                    "Le corps de la requete est mal forme.",
                )
            }

        val wordText = request.wordText
        if (wordText.isBlank() || wordText.length > MAX_WORD_TEXT) {
            return@post call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_BLOCKLIST_TYPE,
                "Invalid blocklist",
                "Le mot a blacklister est invalide.",
            )
        }
        val reason = request.reason?.takeIf { it.isNotBlank() }
        if (reason != null && reason.length > MAX_CLUE_TEXT) {
            return@post call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_BLOCKLIST_TYPE,
                "Invalid blocklist",
                "La justification est trop longue.",
            )
        }

        val correction =
            ClueCorrection(kind = ClueCorrection.Kind.BLOCKLIST_WORD, wordText = wordText, reason = reason)
        // Blocklist skips the last-clue guard (ADR-0110); the use case records it directly.
        val recorded = recordCorrection.execute(correction, createdBy) as RecordCorrectionUseCase.Result.Recorded
        call.respondText(
            text =
                correctionJson.encodeToString(
                    CorrectionAcceptedDto.serializer(),
                    CorrectionAcceptedDto(recorded.correctionId.toString(), "pending"),
                ),
            contentType = ContentType.Application.Json,
            status = HttpStatusCode.Accepted,
        )
    }

    get("/v1/corrections/blocklist-preview") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get

        val word = call.request.queryParameters["word"]
        if (word.isNullOrBlank() || word.length > MAX_WORD_TEXT) {
            return@get call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_BLOCKLIST_TYPE,
                "Invalid blocklist",
                "Le parametre word est invalide.",
            )
        }

        val preview = blocklistPreview.preview(word)
        call.respondText(
            text =
                correctionJson.encodeToString(
                    BlocklistPreviewDto.serializer(),
                    BlocklistPreviewDto(preview.affectedDailies, preview.affectedSolo),
                ),
            contentType = ContentType.Application.Json,
            status = HttpStatusCode.OK,
        )
    }
}

private fun String?.isNullOrUuid(): Boolean = this == null || runCatching { UUID.fromString(this) }.isSuccess

private fun CorrectionRequestDto.toClueCorrection(): ClueCorrection? {
    val kind = ClueCorrection.Kind.fromWire(kind) ?: return null
    if (oldClueText.isBlank() || oldClueText.length > MAX_CLUE_TEXT) return null
    if (wordText != null && (wordText.isBlank() || wordText.length > MAX_WORD_TEXT)) return null
    if (!puzzleId.isNullOrUuid()) return null
    val newText =
        when (kind) {
            ClueCorrection.Kind.REPLACE -> {
                if (newClueText.isNullOrBlank() || newClueText.length > MAX_CLUE_TEXT) return null
                // Many words share a clue, so a replace always names the one it is for (ADR-0108).
                if (wordText == null && puzzleId == null) return null
                newClueText
            }
            // A forbid is word-scoped (ADR-0108): wordText names the word so the last-clue guard runs.
            ClueCorrection.Kind.FORBID_CLUE -> {
                if (wordText.isNullOrBlank()) return null
                null
            }
            // A blocklist has its own dedicated destructive endpoint (ADR-0110); reject it on the generic route.
            ClueCorrection.Kind.BLOCKLIST_WORD -> return null
        }
    return ClueCorrection(kind = kind, oldClueText = oldClueText, wordText = wordText, newClueText = newText)
}

private fun CorrectionProgress.toDto(): CorrectionProgressDto =
    CorrectionProgressDto(
        correctionId = correctionId.toString(),
        kind = kind.wire,
        backfillStatus = backfillStatus.wire,
        gridsMatched = gridsMatched,
        gridsPatched = gridsPatched,
    )

/** `GET /v1/corrections/preview` — read-only impact of a clue correction (ADR-0108), gated by `admin:signalements`. */
fun Route.correctionPreview(
    preview: CorrectionPreviewQuery,
    correctInGrid: CorrectClueInGridUseCase,
) {
    get("/v1/corrections/preview") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get

        val oldClueText = call.request.queryParameters["oldClueText"]
        if (oldClueText.isNullOrBlank() || oldClueText.length > MAX_CLUE_TEXT) {
            return@get call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_CORRECTION_TYPE,
                "Invalid correction",
                "Le parametre oldClueText est invalide.",
            )
        }
        val wordText = call.request.queryParameters["wordText"]?.takeIf { it.isNotBlank() }
        if (wordText != null && wordText.length > MAX_WORD_TEXT) {
            return@get call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_CORRECTION_TYPE,
                "Invalid correction",
                "Le parametre wordText est invalide.",
            )
        }

        val puzzleId = call.request.queryParameters["puzzleId"]
        if (!puzzleId.isNullOrUuid() || (wordText == null && puzzleId == null)) {
            return@get call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_CORRECTION_TYPE,
                "Invalid correction",
                "Il faut un parametre wordText ou puzzleId valide.",
            )
        }

        val result =
            if (wordText != null || puzzleId == null) {
                preview.preview(oldClueText, wordText)
            } else {
                when (val inGrid = correctInGrid.preview(UUID.fromString(puzzleId), oldClueText)) {
                    is CorrectClueInGridUseCase.Result.Done -> inGrid.value
                    is CorrectClueInGridUseCase.Result.Refused -> return@get call.respondClueWordUnknown(inGrid.reason)
                }
            }
        call.respondText(
            text =
                correctionJson.encodeToString(
                    CorrectionPreviewDto.serializer(),
                    CorrectionPreviewDto(result.affectedDailies, result.affectedSolo),
                ),
            contentType = ContentType.Application.Json,
            status = HttpStatusCode.OK,
        )
    }
}

/** `POST /v1/corrections/reverse` — reverse a report's correction (ADR-0116), gated by `admin:signalements`. */
fun Route.correctionReverse(reverse: (oldClueText: String, wordText: String?, reversedBy: UUID, puzzleId: UUID?) -> ClueCorrection.Kind?) {
    post("/v1/corrections/reverse") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@post
        val reversedBy = call.attributes.getOrNull(UserIdKey) ?: return@post

        val request =
            try {
                call.receive<CorrectionReverseRequestDto>()
            } catch (_: SerializationException) {
                return@post call.respondCorrectionProblem(
                    HttpStatusCode.BadRequest,
                    INVALID_CORRECTION_TYPE,
                    "Invalid correction",
                    "Le corps de la requete est mal forme.",
                )
            }

        val oldClueText = request.oldClueText
        if (oldClueText.isBlank() || oldClueText.length > MAX_CLUE_TEXT) {
            return@post call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_CORRECTION_TYPE,
                "Invalid correction",
                "Le parametre oldClueText est invalide.",
            )
        }
        val wordText = request.wordText?.takeIf { it.isNotBlank() }
        if (wordText != null && wordText.length > MAX_WORD_TEXT) {
            return@post call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_CORRECTION_TYPE,
                "Invalid correction",
                "Le parametre wordText est invalide.",
            )
        }

        val puzzleId = request.puzzleId
        if (!puzzleId.isNullOrUuid()) {
            return@post call.respondCorrectionProblem(
                HttpStatusCode.BadRequest,
                INVALID_CORRECTION_TYPE,
                "Invalid correction",
                "Le parametre puzzleId est invalide.",
            )
        }

        val reversedKind = reverse(oldClueText, wordText, reversedBy, puzzleId?.let(UUID::fromString))
        call.respondText(
            text =
                correctionJson.encodeToString(
                    CorrectionReverseResultDto.serializer(),
                    CorrectionReverseResultDto(reversedKind?.wire),
                ),
            contentType = ContentType.Application.Json,
            status = HttpStatusCode.OK,
        )
    }
}

private suspend fun ApplicationCall.respondClueWordUnknown(reason: ClueWord.Unknown) =
    when (reason) {
        ClueWord.NotOnPuzzle ->
            respondCorrectionProblem(
                HttpStatusCode.NotFound,
                CLUE_NOT_ON_PUZZLE_TYPE,
                "Clue not on puzzle",
                "Cette definition n'est pas dans cette grille.",
            )
        ClueWord.OnSeveralWords ->
            respondCorrectionProblem(
                HttpStatusCode.Conflict,
                CLUE_ON_SEVERAL_WORDS_TYPE,
                "Clue on several words",
                "Deux mots de cette grille ont cette definition.",
            )
        ClueWord.AlreadyCorrected ->
            respondCorrectionProblem(
                HttpStatusCode.Conflict,
                CLUE_ALREADY_CORRECTED_TYPE,
                "Clue already corrected",
                "Cette definition a deja ete corrigee dans cette grille.",
            )
    }

private suspend fun ApplicationCall.respondCorrectionProblem(
    status: HttpStatusCode,
    type: String,
    title: String,
    detail: String,
) {
    val problem =
        ProblemDetails(
            type = type,
            title = title,
            status = status.value,
            detail = detail,
            instance = request.local.uri,
        )
    respondText(
        text = Json.encodeToString(ProblemDetails.serializer(), problem),
        contentType = ContentType.parse("application/problem+json"),
        status = status,
    )
}
