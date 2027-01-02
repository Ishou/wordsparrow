package com.bliss.survey.application.usecases

import com.bliss.survey.application.ports.ActionLogRepository
import com.bliss.survey.application.ports.CampaignRepository
import com.bliss.survey.application.ports.PairRatingRepository
import com.bliss.survey.application.ports.PriorLemmaMeta
import com.bliss.survey.application.ports.ProposedByRepository
import com.bliss.survey.application.ports.ProposedContribution
import com.bliss.survey.application.ports.RatingAggregate
import com.bliss.survey.application.ports.RatingRepository
import com.bliss.survey.application.ports.SignalementRepository
import com.bliss.survey.application.ports.SurveyItemRepository
import com.bliss.survey.application.ports.TransactionManager
import com.bliss.survey.application.ports.UserProgress
import com.bliss.survey.application.ports.UserProgressRepository
import com.bliss.survey.domain.model.ActionId
import com.bliss.survey.domain.model.Campaign
import com.bliss.survey.domain.model.CampaignId
import com.bliss.survey.domain.model.ItemId
import com.bliss.survey.domain.model.ItemPair
import com.bliss.survey.domain.model.PairRating
import com.bliss.survey.domain.model.PairRatingId
import com.bliss.survey.domain.model.PlayerReport
import com.bliss.survey.domain.model.Pos
import com.bliss.survey.domain.model.Rating
import com.bliss.survey.domain.model.RatingId
import com.bliss.survey.domain.model.ReportId
import com.bliss.survey.domain.model.ReportStatus
import com.bliss.survey.domain.model.Source
import com.bliss.survey.domain.model.SubmittedAs
import com.bliss.survey.domain.model.SurveyAction
import com.bliss.survey.domain.model.SurveyItem
import com.bliss.survey.domain.model.Tier
import com.bliss.survey.domain.model.UserId
import com.bliss.survey.domain.routing.KCoveragePolicy
import java.time.Instant
import java.util.UUID

class InMemorySurveyItemRepository : SurveyItemRepository {
    val items: MutableMap<ItemId, SurveyItem> = linkedMapOf()
    val retired: MutableSet<ItemId> = mutableSetOf()
    var ratedByUser: Map<UserId, Set<ItemId>> = emptyMap()

    // Items the caller rated qualite=5 (unflagged) in binary mode — eligible as anchors.
    var knownGoodByUser: Map<UserId, Set<ItemId>> = emptyMap()

    // Unordered {leftItemId, rightItemId} sets the caller already gave a pair verdict on.
    var pairRatedByUser: Map<UserId, Set<Set<ItemId>>> = emptyMap()

    override suspend fun findById(id: ItemId): SurveyItem? =
        items[id]?.let { item ->
            trainingWeights[id]?.let { w -> item.copy(trainingWeight = w) } ?: item
        }

    override suspend fun insert(item: SurveyItem) {
        items[item.id] = item
    }

    override suspend fun insertIfAbsent(item: SurveyItem): SurveyItem {
        existingUnretired(item.mot, item.definition)?.let { return it }
        items[item.id] = item
        return item
    }

    private fun existingUnretired(
        mot: String,
        definition: String,
    ): SurveyItem? =
        items.values.firstOrNull {
            it.mot == mot && it.definition == definition && it.retiredAt == null && it.id !in retired
        }

    override suspend fun retire(
        id: ItemId,
        at: Instant,
    ) {
        retired += id
        items[id]?.let { items[id] = it.copy(retiredAt = at) }
    }

    override suspend fun updatePos(
        id: ItemId,
        pos: Pos,
    ) {
        items[id]?.let { items[id] = it.copy(pos = pos) }
    }

    override suspend fun pickUnratedForUser(
        userId: UserId,
        tier: Tier,
        exclude: Set<ItemId>,
    ): SurveyItem? =
        items.values
            .filter { it.tier == tier && it.id !in exclude && it.id !in retired }
            .firstOrNull()

    override suspend fun pickPairForUser(
        userId: UserId,
        exclude: Set<ItemId>,
    ): ItemPair? = anchorPairForUser(userId, exclude) ?: fallbackPairForUser(userId, exclude)

    private fun anchorPairForUser(
        userId: UserId,
        exclude: Set<ItemId>,
    ): ItemPair? {
        val rated = ratedByUser[userId].orEmpty()
        val knownGood = knownGoodByUser[userId].orEmpty()
        val pairRated = pairRatedByUser[userId].orEmpty()
        for (anchor in items.values) {
            if (anchor.id in retired || anchor.id !in knownGood || anchor.id in exclude) continue
            val sibling =
                items.values.firstOrNull {
                    it.mot == anchor.mot &&
                        it.id != anchor.id &&
                        it.id !in retired &&
                        it.id !in exclude &&
                        it.id !in rated &&
                        setOf(anchor.id, it.id) !in pairRated
                } ?: continue
            return ItemPair(mot = anchor.mot, left = anchor, right = sibling)
        }
        return null
    }

    private fun fallbackPairForUser(
        userId: UserId,
        exclude: Set<ItemId>,
    ): ItemPair? {
        val rated = ratedByUser[userId].orEmpty()
        val pairRated = pairRatedByUser[userId].orEmpty()
        val eligible =
            items.values.filter {
                it.id !in retired && it.id !in exclude && it.id !in rated
            }
        val byMot = eligible.groupBy { it.mot }.filterValues { it.size >= 2 }
        for ((mot, candidates) in byMot) {
            val pair =
                candidates.indices
                    .asSequence()
                    .flatMap { i ->
                        ((i + 1) until candidates.size).asSequence().map { candidates[i] to candidates[it] }
                    }.firstOrNull { (l, r) -> setOf(l.id, r.id) !in pairRated }
            if (pair != null) return ItemPair(mot = mot, left = pair.first, right = pair.second)
        }
        return null
    }

    override suspend fun countUnretiredByTier(): Map<Tier, Int> =
        items.values
            .filter { it.id !in retired }
            .groupingBy { it.tier }
            .eachCount()

    var saturated: List<ItemId> = emptyList()

    override suspend fun listSaturated(policy: KCoveragePolicy): List<ItemId> = saturated

    var proposedByUser: Map<UserId, List<ProposedContribution>> = emptyMap()

    override suspend fun listProposedByUser(userId: UserId): List<ProposedContribution> = proposedByUser[userId] ?: emptyList()

    override suspend fun deleteByIds(ids: Collection<ItemId>) {
        for (id in ids) items.remove(id)
    }

    override suspend fun deleteProposedWithRatings(ids: Collection<ItemId>) =
        deleteByIds(ids.filter { items[it]?.source == Source.RATER_PROPOSED })

    val trainingWeights: MutableMap<ItemId, Double> = linkedMapOf()

    override suspend fun updateTrainingWeight(
        id: ItemId,
        weight: Double,
    ) {
        trainingWeights[id] = weight
    }
}

class InMemoryPairRatingRepository : PairRatingRepository {
    val rows: MutableList<PairRating> = mutableListOf()

    override suspend fun insert(rating: PairRating): Boolean {
        if (rating.userId != null) {
            val unorderedKey =
                setOf(rating.leftItemId, rating.rightItemId)
            val duplicate =
                rows.any { existing ->
                    existing.userId == rating.userId &&
                        setOf(existing.leftItemId, existing.rightItemId) == unorderedKey
                }
            if (duplicate) return false
        }
        rows += rating
        return true
    }

    override suspend fun deleteById(id: PairRatingId) {
        rows.removeAll { it.id == id }
    }

    override suspend fun anonymiseForUser(userId: UserId) {
        rows.replaceAll { if (it.userId == userId) it.copy(userId = null, latencyMs = null) else it }
    }
}

class InMemoryRatingRepository : RatingRepository {
    val ratings: MutableList<Rating> = mutableListOf()
    val anonymisedUsers: MutableSet<UserId> = mutableSetOf()
    val itemIdToMot: MutableMap<ItemId, String> = mutableMapOf()

    override suspend fun findAuthRating(
        itemId: ItemId,
        userId: UserId,
    ): Rating? =
        ratings.firstOrNull {
            it.itemId == itemId && it.userId == userId && it.submittedAs == SubmittedAs.AUTH
        }

    override suspend fun insert(rating: Rating) {
        ratings += rating
    }

    override suspend fun deleteByIds(ids: List<RatingId>) {
        ratings.removeAll { it.id in ids }
    }

    override suspend fun countByItem(itemId: ItemId): Int = ratings.count { it.itemId == itemId }

    override suspend fun anonymiseForUser(userId: UserId) {
        anonymisedUsers += userId
        val targets = ratings.withIndex().filter { it.value.userId == userId }
        for ((idx, r) in targets) {
            ratings[idx] =
                r.copy(
                    userId = null,
                    submittedAs = SubmittedAs.ANON,
                    proposedItemId = null,
                )
        }
    }

    var aggregateOverride: List<RatingAggregate>? = null

    override suspend fun aggregateForExport(
        since: Instant?,
        settledBefore: Instant,
    ): List<RatingAggregate> = aggregateOverride ?: emptyList()

    override suspend fun priorMetaForMot(mot: String): PriorLemmaMeta {
        val matched = ratings.filter { itemIdToMot[it.itemId] == mot }
        return PriorLemmaMeta(
            senses = matched.mapNotNull { it.targetSense },
            subTags = matched.flatMap { it.subTags },
        )
    }
}

open class InMemorySignalementRepository : SignalementRepository {
    val reports: MutableList<PlayerReport> = mutableListOf()

    override suspend fun insert(report: PlayerReport): Boolean {
        // Mirrors the partial unique index: only authenticated reports dedupe on (reporter, clue, puzzle).
        if (report.reporterId != null &&
            report.puzzleId != null &&
            reports.any { it.reporterId == report.reporterId && it.clueText == report.clueText && it.puzzleId == report.puzzleId }
        ) {
            return false
        }
        reports += report
        return true
    }

    override suspend fun findExisting(
        reporterId: UserId,
        clueText: String,
        puzzleId: UUID?,
    ): ReportId? =
        puzzleId?.let { pid ->
            reports
                .firstOrNull { it.reporterId == reporterId && it.clueText == clueText && it.puzzleId == pid }
                ?.id
        }

    override suspend fun listPending(): List<PlayerReport> = reports.filter { it.status == ReportStatus.PENDING }

    override suspend fun listHandled(limit: Int): List<PlayerReport> =
        reports
            .filter { it.status != ReportStatus.PENDING }
            .sortedByDescending { it.triagedAt ?: Instant.MIN }
            .take(limit)

    override suspend fun findById(id: ReportId): PlayerReport? = reports.firstOrNull { it.id == id }

    override suspend fun updateStatus(
        id: ReportId,
        status: ReportStatus,
        triagedBy: UserId,
        triagedAt: Instant,
    ) {
        val decided = findById(id) ?: return
        reports.replaceAll {
            if (!it.sameGroup(decided) || it.createdAt > decided.createdAt || it.status != ReportStatus.PENDING) {
                it
            } else {
                it.copy(status = status, triagedBy = triagedBy, triagedAt = triagedAt, note = null)
            }
        }
    }

    override suspend fun revertToPending(id: ReportId) {
        val reopened = findById(id) ?: return
        reports.replaceAll {
            if (it.sameGroup(reopened)) it.copy(status = ReportStatus.PENDING, triagedBy = null, triagedAt = null) else it
        }
    }

    private fun PlayerReport.sameGroup(other: PlayerReport) =
        clueText == other.clueText && reason == other.reason && puzzleId == other.puzzleId && triagedAt == other.triagedAt

    override suspend fun anonymiseForUser(userId: UserId) {
        val targets = reports.withIndex().filter { it.value.reporterId == userId }
        for ((idx, r) in targets) {
            reports[idx] = r.copy(reporterId = null)
        }
    }

    override suspend fun eraseHandledNotes(): Int {
        val noted = reports.count { it.status != ReportStatus.PENDING && it.note != null }
        reports.replaceAll { if (it.status == ReportStatus.PENDING) it else it.copy(note = null) }
        return noted
    }

    override suspend fun deleteHandledUntil(cutoff: Instant): Int {
        val before = reports.size
        reports.removeAll { it.status != ReportStatus.PENDING && it.triagedAt?.isAfter(cutoff) == false }
        return before - reports.size
    }
}

class InMemoryProposedByRepository : ProposedByRepository {
    data class Link(
        val itemId: ItemId,
        val userId: UserId,
        var optedOut: Boolean,
    )

    val links: MutableList<Link> = mutableListOf()

    override suspend fun insert(
        itemId: ItemId,
        userId: UserId,
        optedOut: Boolean,
    ) {
        links += Link(itemId, userId, optedOut)
    }

    override suspend fun setOptOut(
        userId: UserId,
        optedOut: Boolean,
    ) {
        links.filter { it.userId == userId }.forEach { it.optedOut = optedOut }
    }

    override suspend fun listOptedOutByUser(userId: UserId): List<ItemId> =
        links
            .filter { it.userId == userId && it.optedOut }
            .map { it.itemId }

    override suspend fun delete(
        itemId: ItemId,
        userId: UserId,
    ) {
        links.removeAll { it.itemId == itemId && it.userId == userId }
    }

    override suspend fun deleteByUser(userId: UserId) {
        links.removeAll { it.userId == userId }
    }
}

class InMemoryUserProgressRepository : UserProgressRepository {
    val progress: MutableMap<UserId, UserProgress> = linkedMapOf()
    val deleted: MutableSet<UserId> = mutableSetOf()

    override suspend fun incrementItemsRated(
        userId: UserId,
        at: Instant,
    ) {
        val existing = progress[userId]
        progress[userId] =
            existing?.copy(itemsRated = existing.itemsRated + 1, lastRatedAt = at)
                ?: UserProgress(userId, 1, null, at)
    }

    override suspend fun decrementItemsRated(
        userId: UserId,
        by: Int,
        priorLastRatedAt: Instant?,
    ) {
        val existing = progress[userId] ?: return
        progress[userId] =
            existing.copy(
                itemsRated = maxOf(existing.itemsRated - by, 0),
                lastRatedAt = priorLastRatedAt,
            )
    }

    override suspend fun updateCalibrationAgreement(
        userId: UserId,
        agreement: Double,
    ) {
        val existing = progress[userId]
        progress[userId] =
            existing?.copy(calibrationAgreement = agreement)
                ?: UserProgress(userId, 0, agreement, null)
    }

    override suspend fun get(userId: UserId): UserProgress? = progress[userId]

    override suspend fun deleteByUser(userId: UserId) {
        deleted += userId
        progress.remove(userId)
    }
}

class InMemoryActionLogRepository : ActionLogRepository {
    val actions: MutableList<SurveyAction> = mutableListOf()

    override suspend fun insert(action: SurveyAction) {
        actions += action
    }

    override suspend fun findByTokenHash(tokenHash: ByteArray): SurveyAction? =
        actions.firstOrNull {
            it.undoTokenHash.contentEquals(tokenHash)
        }

    override suspend fun markUndone(
        id: ActionId,
        at: Instant,
    ): Boolean {
        val entry = actions.withIndex().firstOrNull { it.value.id == id && it.value.undoneAt == null } ?: return false
        actions[entry.index] = entry.value.copy(undoneAt = at)
        return true
    }

    override suspend fun scrubUser(userId: UserId) {
        actions.withIndex().filter { it.value.userId == userId }.forEach { (idx, a) ->
            actions[idx] = a.copy(userId = null)
        }
    }
}

class InMemoryCampaignRepository(
    private val campaign: Campaign?,
) : CampaignRepository {
    override suspend fun findOpen(): Campaign? = campaign?.takeIf { it.isOpen }

    override suspend fun findCurrent(): Campaign? = campaign

    override suspend fun findById(id: CampaignId): Campaign? = campaign?.takeIf { it.id == id }
}

// Pass-through tx: the in-memory fakes share no connection, so commit/rollback is a no-op.
val passThroughTransactionManager: TransactionManager =
    object : TransactionManager {
        override suspend fun <T> inTransaction(block: suspend () -> T): T = block()
    }
