package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.ClanApi
import com.hokm.platform.data.remote.ClanDetailsDto
import com.hokm.platform.data.remote.ClanDto
import com.hokm.platform.data.remote.ClanMemberDto
import com.hokm.platform.data.remote.ClanSearchResultDto
import com.hokm.platform.data.remote.ClanWeeklyLeaderboardDto
import com.hokm.platform.data.remote.ClanWeeklyLeaderboardEntryDto
import com.hokm.platform.data.remote.ClanWeeklyScoreDto
import com.hokm.platform.data.remote.CreateClanBody
import com.hokm.platform.data.remote.SetMemberRoleBody
import com.hokm.platform.domain.ClanDetails
import com.hokm.platform.domain.ClanMemberInfo
import com.hokm.platform.domain.ClanRole
import com.hokm.platform.domain.ClanSummary
import com.hokm.platform.domain.ClanWeeklyLeaderboard
import com.hokm.platform.domain.ClanWeeklyLeaderboardEntry
import com.hokm.platform.domain.ClanWeeklyScore
import com.hokm.platform.domain.MyClan

class ClanRepository(private val clanApi: ClanApi) {

    suspend fun createClan(name: String, tag: String, description: String?): MyClan {
        val dto = clanApi.createClan(CreateClanBody(name = name, tag = tag, description = description))
        // POST /clans برخلاف GET /clans/me مقدار myRole رو برنمی‌گردونه - سازنده همیشه LEADERه.
        return dto.toDomain(defaultRole = ClanRole.LEADER)
    }

    suspend fun searchClans(query: String): List<ClanSummary> =
        clanApi.searchClans(query = query).clans.map { it.toDomain() }

    /** کلن فعلی کاربر - null اگه عضو هیچ کلنی نیست. */
    suspend fun getMyClan(): MyClan? = clanApi.getMyClan().clan?.toDomain(defaultRole = ClanRole.MEMBER)

    suspend fun getClanDetails(clanId: String): ClanDetails = clanApi.getClanDetails(clanId).toDomain()

    suspend fun joinClan(clanId: String) {
        clanApi.joinClan(clanId)
    }

    /** @return true اگه با خروج، کلن کامل منحل شده (آخرین عضو بوده). */
    suspend fun leaveClan(): Boolean = clanApi.leaveClan().disbanded

    suspend fun kickMember(targetUserId: String) {
        clanApi.kickMember(targetUserId)
    }

    suspend fun setMemberRole(targetUserId: String, role: ClanRole) {
        require(role == ClanRole.DEPUTY || role == ClanRole.MEMBER) { "فقط DEPUTY یا MEMBER قابل‌تنظیم دستیه" }
        clanApi.setMemberRole(targetUserId, SetMemberRoleBody(role.name))
    }

    suspend fun transferLeadership(targetUserId: String) {
        clanApi.transferLeadership(targetUserId)
    }

    suspend fun getWeeklyLeaderboard(): ClanWeeklyLeaderboard = clanApi.getWeeklyLeaderboard().toDomain()

    suspend fun getClanWeeklyScore(clanId: String): ClanWeeklyScore = clanApi.getClanWeeklyScore(clanId).toDomain()
}

private fun ClanDto.toDomain(defaultRole: ClanRole) = MyClan(
    id = id,
    name = name,
    tag = tag,
    description = description,
    avatarUrl = avatarUrl,
    capacity = capacity,
    myRole = myRole?.let { ClanRole.fromRaw(it) } ?: defaultRole,
)

private fun ClanSearchResultDto.toDomain() = ClanSummary(
    id = id,
    name = name,
    tag = tag,
    description = description,
    avatarUrl = avatarUrl,
    capacity = capacity,
    memberCount = memberCount,
)

private fun ClanMemberDto.toDomain() = ClanMemberInfo(
    userId = userId,
    username = username,
    displayName = displayName,
    avatarUrl = avatarUrl,
    role = ClanRole.fromRaw(role),
    joinedAt = joinedAt,
)

private fun ClanDetailsDto.toDomain() = ClanDetails(
    id = id,
    name = name,
    tag = tag,
    description = description,
    avatarUrl = avatarUrl,
    capacity = capacity,
    createdAt = createdAt,
    members = members.map { it.toDomain() },
)

private fun ClanWeeklyLeaderboardEntryDto.toDomain() = ClanWeeklyLeaderboardEntry(
    rank = rank,
    clanId = clanId,
    name = name,
    tag = tag,
    avatarUrl = avatarUrl,
    score = score,
)

private fun ClanWeeklyLeaderboardDto.toDomain() = ClanWeeklyLeaderboard(
    weekStart = weekStart,
    entries = entries.map { it.toDomain() },
)

private fun ClanWeeklyScoreDto.toDomain() = ClanWeeklyScore(weekStart = weekStart, score = score)