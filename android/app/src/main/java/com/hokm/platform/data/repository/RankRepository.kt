package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.LeaderboardDto
import com.hokm.platform.data.remote.LeaderboardEntryDto
import com.hokm.platform.data.remote.RankApi
import com.hokm.platform.data.remote.RankSummaryDto
import com.hokm.platform.data.remote.SeasonDto
import com.hokm.platform.domain.Leaderboard
import com.hokm.platform.domain.LeaderboardEntry
import com.hokm.platform.domain.RankSummary
import com.hokm.platform.domain.RankTier
import com.hokm.platform.domain.Season

class RankRepository(private val rankApi: RankApi) {

    suspend fun getMyRank(): RankSummary = rankApi.getMyRank().toDomain()

    suspend fun getUserRank(userId: String): RankSummary = rankApi.getUserRank(userId).toDomain()

    suspend fun getGlobalLeaderboard(limit: Int = 50, offset: Int = 0): Leaderboard =
        rankApi.getLeaderboard(limit = limit, offset = offset).toDomain()

    suspend fun getFriendsLeaderboard(): Leaderboard = rankApi.getFriendsLeaderboard().toDomain()

    suspend fun getCurrentSeason(): Season = rankApi.getCurrentSeason().season.toDomain()
}

private fun SeasonDto.toDomain() = Season(
    id = id,
    name = name,
    startDate = startDate,
    endDate = endDate,
)

private fun RankSummaryDto.toDomain() = RankSummary(
    season = season.toDomain(),
    eloScore = eloScore,
    tier = RankTier.fromRaw(tier),
    gamesPlayed = gamesPlayed,
    gamesWon = gamesWon,
    winRate = winRate,
    globalRank = globalRank,
)

private fun LeaderboardEntryDto.toDomain() = LeaderboardEntry(
    rank = rank,
    userId = userId,
    username = username,
    displayName = displayName,
    avatarUrl = avatarUrl,
    eloScore = eloScore,
    tier = RankTier.fromRaw(tier),
    gamesPlayed = gamesPlayed,
    gamesWon = gamesWon,
    isSelf = isSelf ?: false,
)

private fun LeaderboardDto.toDomain() = Leaderboard(
    season = season.toDomain(),
    entries = entries.map { it.toDomain() },
)
