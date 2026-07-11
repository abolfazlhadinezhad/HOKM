package com.hokm.platform.data.remote

import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

data class SeasonDto(
    val id: String,
    val name: String,
    val startDate: String?,
    val endDate: String?,
)

data class RankSummaryDto(
    val season: SeasonDto,
    val eloScore: Int,
    val tier: String,
    val gamesPlayed: Int,
    val gamesWon: Int,
    val winRate: Double,
    val globalRank: Int?,
)

data class LeaderboardEntryDto(
    val rank: Int,
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val eloScore: Int,
    val tier: String,
    val gamesPlayed: Int,
    val gamesWon: Int,
    val isSelf: Boolean? = null,
)

data class LeaderboardDto(
    val season: SeasonDto,
    val entries: List<LeaderboardEntryDto>,
)

data class SeasonResponseDto(
    val season: SeasonDto,
)

interface RankApi {
    /** GET /api/rank/me - رتبه/آمار کاربر جاری در فصل فعال */
    @GET("rank/me")
    suspend fun getMyRank(@Query("gameType") gameType: String = "HOKM"): RankSummaryDto

    /** GET /api/rank/users/:userId - رتبه/آمار یک کاربر دلخواه */
    @GET("rank/users/{userId}")
    suspend fun getUserRank(
        @Path("userId") userId: String,
        @Query("gameType") gameType: String = "HOKM",
    ): RankSummaryDto

    /** GET /api/rank/leaderboard - لیدربرد جهانی فصل جاری */
    @GET("rank/leaderboard")
    suspend fun getLeaderboard(
        @Query("limit") limit: Int = 50,
        @Query("offset") offset: Int = 0,
        @Query("gameType") gameType: String = "HOKM",
    ): LeaderboardDto

    /** GET /api/rank/leaderboard/friends - لیدربرد دوستان کاربر جاری */
    @GET("rank/leaderboard/friends")
    suspend fun getFriendsLeaderboard(@Query("gameType") gameType: String = "HOKM"): LeaderboardDto

    /** GET /api/rank/season - اطلاعات فصل جاری */
    @GET("rank/season")
    suspend fun getCurrentSeason(): SeasonResponseDto
}
