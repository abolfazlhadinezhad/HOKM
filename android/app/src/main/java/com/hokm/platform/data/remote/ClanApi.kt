package com.hokm.platform.data.remote

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

// ============================================================================
// DTOs - دقیقاً معادل خروجی JSON کنترلرهای src/controllers/clan.controller.js
// ============================================================================

data class ClanDto(
    val id: String,
    val name: String,
    val tag: String,
    val description: String?,
    val avatarUrl: String?,
    val capacity: Int,
    // فقط در GET /clans/me حضور داره (نگاه کن به clanService.getMyClan که
    // {...clan, myRole} برمی‌گردونه)
    val myRole: String? = null,
)

data class CreateClanBody(val name: String, val tag: String, val description: String? = null)

data class ClanSearchResultsResponse(val clans: List<ClanSearchResultDto>)
data class ClanSearchResultDto(
    val id: String,
    val name: String,
    val tag: String,
    val description: String?,
    val avatarUrl: String?,
    val capacity: Int,
    val memberCount: Int,
)

data class MyClanResponse(val clan: ClanDto?)

data class ClanMemberDto(
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val role: String,
    val joinedAt: String,
)

data class ClanDetailsDto(
    val id: String,
    val name: String,
    val tag: String,
    val description: String?,
    val avatarUrl: String?,
    val capacity: Int,
    val createdAt: String,
    val members: List<ClanMemberDto>,
)

/**
 * خروجی POST /clans/members/:targetUserId/role - سرور مستقیم نتیجه‌ی خام
 * prisma.clanMember.update() رو برمی‌گردونه (بدون include)، یعنی فقط
 * userId/clanId/role/joinedAt؛ نه username/displayName مثل ClanMemberDto.
 */
data class RawClanMemberDto(
    val userId: String,
    val clanId: String,
    val role: String,
    val joinedAt: String,
)

data class LeaveClanResponse(val disbanded: Boolean)

data class SetMemberRoleBody(val role: String)

data class ClanWeeklyLeaderboardEntryDto(
    val rank: Int,
    val clanId: String,
    val name: String,
    val tag: String,
    val avatarUrl: String?,
    val score: Int,
)

data class ClanWeeklyLeaderboardDto(
    val weekStart: String,
    val entries: List<ClanWeeklyLeaderboardEntryDto>,
)

data class ClanWeeklyScoreDto(val weekStart: String, val score: Int)

interface ClanApi {
    /** POST /api/clans - ساخت کلن جدید */
    @POST("clans")
    suspend fun createClan(@Body body: CreateClanBody): ClanDto

    /** GET /api/clans/search?q=&limit= */
    @GET("clans/search")
    suspend fun searchClans(@Query("q") query: String, @Query("limit") limit: Int = 20): ClanSearchResultsResponse

    /** GET /api/clans/me - کلن فعلی کاربر جاری (یا null) */
    @GET("clans/me")
    suspend fun getMyClan(): MyClanResponse

    /** GET /api/clans/:clanId - جزئیات کامل یک کلن (اعضا شامل) */
    @GET("clans/{clanId}")
    suspend fun getClanDetails(@Path("clanId") clanId: String): ClanDetailsDto

    /** POST /api/clans/:clanId/join */
    @POST("clans/{clanId}/join")
    suspend fun joinClan(@Path("clanId") clanId: String)

    /** POST /api/clans/leave */
    @POST("clans/leave")
    suspend fun leaveClan(): LeaveClanResponse

    /** POST /api/clans/members/:targetUserId/kick - فقط رهبر */
    @POST("clans/members/{targetUserId}/kick")
    suspend fun kickMember(@Path("targetUserId") targetUserId: String)

    /** POST /api/clans/members/:targetUserId/role - فقط رهبر، role: DEPUTY|MEMBER */
    @POST("clans/members/{targetUserId}/role")
    suspend fun setMemberRole(@Path("targetUserId") targetUserId: String, @Body body: SetMemberRoleBody): RawClanMemberDto

    /** POST /api/clans/members/:targetUserId/transfer-leadership - فقط رهبر فعلی */
    @POST("clans/members/{targetUserId}/transfer-leadership")
    suspend fun transferLeadership(@Path("targetUserId") targetUserId: String)

    /** GET /api/clans/leaderboard/weekly */
    @GET("clans/leaderboard/weekly")
    suspend fun getWeeklyLeaderboard(@Query("limit") limit: Int = 50): ClanWeeklyLeaderboardDto

    /** GET /api/clans/:clanId/weekly-score */
    @GET("clans/{clanId}/weekly-score")
    suspend fun getClanWeeklyScore(@Path("clanId") clanId: String): ClanWeeklyScoreDto
}