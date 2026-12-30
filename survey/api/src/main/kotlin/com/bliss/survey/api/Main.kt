package com.bliss.survey.api

import com.bliss.survey.api.auth.SessionPrincipal
import com.bliss.survey.api.config.SurveyApiConfig
import com.bliss.survey.application.filters.FilterPipeline
import com.bliss.survey.application.ports.Clock
import com.bliss.survey.application.ports.EmailSender
import com.bliss.survey.application.ports.GridWordResolver
import com.bliss.survey.application.ports.IdGenerator
import com.bliss.survey.application.ports.RandomFactory
import com.bliss.survey.application.ports.TokenGenerator
import com.bliss.survey.application.usecases.AnonymizeUserRatingsUseCase
import com.bliss.survey.application.usecases.DecideSignalementUseCase
import com.bliss.survey.application.usecases.GetCurrentCampaignUseCase
import com.bliss.survey.application.usecases.GetLemmaMetaUseCase
import com.bliss.survey.application.usecases.GetNextItemUseCase
import com.bliss.survey.application.usecases.GetNextPairUseCase
import com.bliss.survey.application.usecases.ListHandledSignalementsUseCase
import com.bliss.survey.application.usecases.ListSignalementsUseCase
import com.bliss.survey.application.usecases.RecomputeTrainingWeightUseCase
import com.bliss.survey.application.usecases.SubmitPairRatingUseCase
import com.bliss.survey.application.usecases.SubmitRatingUseCase
import com.bliss.survey.application.usecases.SubmitSignalementUseCase
import com.bliss.survey.application.usecases.UndoActionUseCase
import com.bliss.survey.application.usecases.UndoSignalementUseCase
import com.bliss.survey.domain.routing.StratifiedSampler
import com.bliss.survey.domain.routing.TierWeights
import com.bliss.survey.domain.weight.GoldWindowPolicy
import com.bliss.survey.infrastructure.email.SurveyBrevoConfig
import com.bliss.survey.infrastructure.email.SurveyBrevoEmailSender
import com.bliss.survey.infrastructure.grid.GridWordResolverClient
import com.bliss.survey.infrastructure.identity.CachedSessionVerifier
import com.bliss.survey.infrastructure.identity.IdentityClient
import com.bliss.survey.infrastructure.language.LinguaLanguageDetector
import com.bliss.survey.infrastructure.nats.MaxDeliveriesDlqRepublisher
import com.bliss.survey.infrastructure.nats.UserDeletedConsumer
import com.bliss.survey.infrastructure.nats.UserRoleChangedConsumer
import com.bliss.survey.infrastructure.persistence.PgActionLogRepository
import com.bliss.survey.infrastructure.persistence.PgCampaignRepository
import com.bliss.survey.infrastructure.persistence.PgMaintainerRoleRepository
import com.bliss.survey.infrastructure.persistence.PgPairRatingRepository
import com.bliss.survey.infrastructure.persistence.PgProposedByRepository
import com.bliss.survey.infrastructure.persistence.PgRatingRepository
import com.bliss.survey.infrastructure.persistence.PgSignalementRepository
import com.bliss.survey.infrastructure.persistence.PgSurveyItemRepository
import com.bliss.survey.infrastructure.persistence.PgTransactionManager
import com.bliss.survey.infrastructure.persistence.PgUserProgressRepository
import com.bliss.survey.infrastructure.persistence.SurveyDatabase
import com.fasterxml.uuid.Generators
import io.ktor.server.cio.CIO
import io.ktor.server.engine.embeddedServer
import io.nats.client.Nats
import io.nats.client.Options
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import java.security.SecureRandom
import java.time.Instant
import java.util.Base64
import kotlin.random.Random
import io.ktor.client.engine.cio.CIO as ClientCIO

// Production entry-point; tests use Application.surveyApiModule(wiring, config) directly.
fun main() {
    val config = SurveyApiConfig.load()
    val dataSource = SurveyDatabase.create(config.jdbcUrl, config.dbUser, config.dbPassword)

    val items = PgSurveyItemRepository(dataSource)
    val ratings = PgRatingRepository(dataSource)
    val pairRatings = PgPairRatingRepository(dataSource)
    val proposedBy = PgProposedByRepository(dataSource)
    val progress = PgUserProgressRepository(dataSource)
    val campaignRepository = PgCampaignRepository(dataSource)
    val maintainerRoles = PgMaintainerRoleRepository(dataSource)
    val actionLog = PgActionLogRepository(dataSource)
    val signalements = PgSignalementRepository(dataSource)
    val txManager = PgTransactionManager(dataSource)
    val goldPolicy = GoldWindowPolicy(config.goldCutoff, config.goldMultiplier)
    val recompute = RecomputeTrainingWeightUseCase(maintainerRoles, items, goldPolicy)

    val clock = Clock { Instant.now() }
    val ids = IdGenerator { Generators.timeBasedEpochGenerator().generate() }
    val randomFactory = RandomFactory { Random.Default }
    val secureRandom = SecureRandom()
    val tokens =
        TokenGenerator {
            val bytes = ByteArray(32)
            secureRandom.nextBytes(bytes)
            Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        }

    val languageDetector = LinguaLanguageDetector()
    val getNextItem = GetNextItemUseCase(items, StratifiedSampler(TierWeights.DEFAULT), randomFactory)
    val submitRating =
        SubmitRatingUseCase(
            items = items,
            ratings = ratings,
            proposedBy = proposedBy,
            progress = progress,
            filters = FilterPipeline.default(languageDetector),
            ids = ids,
            clock = clock,
            campaigns = campaignRepository,
            recompute = recompute,
            actions = actionLog,
            tokens = tokens,
            tx = txManager,
        )
    val getLemmaMeta = GetLemmaMetaUseCase(ratings)
    val getNextPair = GetNextPairUseCase(items)
    val submitPairRating =
        SubmitPairRatingUseCase(
            items = items,
            ratings = ratings,
            pairRatings = pairRatings,
            progress = progress,
            ids = ids,
            clock = clock,
            campaigns = campaignRepository,
            actions = actionLog,
            tokens = tokens,
            tx = txManager,
        )
    val undoAction =
        UndoActionUseCase(
            actions = actionLog,
            ratings = ratings,
            pairRatings = pairRatings,
            items = items,
            proposedBy = proposedBy,
            progress = progress,
            campaigns = campaignRepository,
            tx = txManager,
            clock = clock,
        )
    val getCurrentCampaign = GetCurrentCampaignUseCase(campaignRepository)

    // No-op when the Brevo key is absent (dark launch); harm alerts are simply skipped until the secret lands.
    val emailSender: EmailSender =
        config.brevoApiKey?.let { key ->
            SurveyBrevoEmailSender(
                ClientCIO.create(),
                SurveyBrevoConfig(apiKey = key, senderEmail = config.emailSender, senderName = "WordSparrow"),
            )
        } ?: EmailSender { }
    // No-op resolver when grid config is absent (dark launch); reports still persist with the word unresolved (ADR-0111).
    val gridWordResolver: GridWordResolver =
        if (config.gridBaseUrl != null && config.wordValidateServiceToken != null) {
            GridWordResolverClient(config.gridBaseUrl, config.wordValidateServiceToken)
        } else {
            GridWordResolver { _, _ -> null }
        }
    val submitSignalement =
        SubmitSignalementUseCase(
            reports = signalements,
            ids = ids,
            clock = clock,
            email = emailSender,
            gridWordResolver = gridWordResolver,
            tx = txManager,
            maintainerAddress = config.maintainerEmail,
        )
    val listSignalements = ListSignalementsUseCase(signalements)
    val listHandledSignalements = ListHandledSignalementsUseCase(signalements)
    val undoSignalement = UndoSignalementUseCase(signalements)
    val decideSignalement = DecideSignalementUseCase(signalements)

    val identityClient = IdentityClient(config.identityBaseUrl)
    val sessionVerifier = CachedSessionVerifier(identityClient)

    // ADR-0049 — must start before Ktor serves so redelivery-on-boot events are captured.
    val anonymise =
        AnonymizeUserRatingsUseCase(ratings, pairRatings, proposedBy, items, progress, maintainerRoles, actionLog, signalements)
    // Unlimited reconnects: the default closes the connection for good after a two-minute NATS outage.
    val natsConn =
        Nats.connect(
            Options
                .Builder()
                .server(config.natsUrl)
                .maxReconnects(-1)
                .build(),
        )
    val consumerScope = CoroutineScope(SupervisorJob())
    val userDeletedConsumer = UserDeletedConsumer(natsConn, anonymise, consumerScope)
    userDeletedConsumer.start()
    MaxDeliveriesDlqRepublisher(
        connection = natsConn,
        jetStreamManagement = natsConn.jetStreamManagement(),
        streamName = UserDeletedConsumer.STREAM_NAME,
        consumerNames = listOf(UserDeletedConsumer.DURABLE_NAME),
    ).start()
    val userRoleChangedConsumer = UserRoleChangedConsumer(natsConn, recompute, consumerScope)
    userRoleChangedConsumer.start()

    val wiring =
        Wiring(
            verifySession = { cookie ->
                sessionVerifier.verify(cookie)?.let { SessionPrincipal(it.userId, it.capabilities) }
            },
            getNextItem = getNextItem,
            submitRating = { cmd -> submitRating.execute(cmd) },
            getNextPair = getNextPair,
            submitPairRating = { cmd -> submitPairRating.execute(cmd) },
            submitSignalement = { cmd -> submitSignalement.execute(cmd) },
            listSignalements = { viewerId -> listSignalements.execute(viewerId) },
            listHandledSignalements = { listHandledSignalements.execute() },
            undoSignalement = { id -> undoSignalement.execute(id) },
            decideSignalement = { id, decision, uid -> decideSignalement.decide(id, decision, uid, clock.now()) },
            undoAction = { token, uid -> undoAction.execute(token, uid) },
            getCurrentCampaign = getCurrentCampaign,
            getLemmaMeta = getLemmaMeta,
            items = items,
            proposedBy = proposedBy,
            userProgress = progress,
            userDeletedConsumer = userDeletedConsumer,
            userRoleChangedConsumer = userRoleChangedConsumer,
            closeNats = { natsConn.close() },
        )

    embeddedServer(CIO, port = config.port, host = "0.0.0.0") {
        surveyApiModule(wiring, config)
    }.start(wait = true)
}
