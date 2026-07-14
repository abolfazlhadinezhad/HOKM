package com.hokm.platform.domain

/** نقش یک عضو در کلن - دقیقاً معادل enum ClanRole سمت بک‌اند (schema.prisma). */
enum class ClanRole {
    LEADER,
    DEPUTY,
    MEMBER;

    val displayName: String
        get() = when (this) {
            LEADER -> "رهبر"
            DEPUTY -> "معاون"
            MEMBER -> "عضو"
        }

    companion object {
        fun fromRaw(raw: String?): ClanRole = entries.find { it.name == raw } ?: MEMBER
    }
}

/** خلاصه‌ی یک کلن - خروجی جست‌وجو (GET /api/clans/search). */
data class ClanSummary(
    val id: String,
    val name: String,
    val tag: String,
    val description: String?,
    val avatarUrl: String?,
    val capacity: Int,
    val memberCount: Int,
)

/** کلن فعلی کاربر جاری (GET /api/clans/me) - شامل نقش خودش هم هست. */
data class MyClan(
    val id: String,
    val name: String,
    val tag: String,
    val description: String?,
    val avatarUrl: String?,
    val capacity: Int,
    val myRole: ClanRole,
)

/** یک عضو در جزئیات کامل کلن. */
data class ClanMemberInfo(
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val role: ClanRole,
    val joinedAt: String,
)

/** جزئیات کامل یک کلن به همراه لیست اعضا (GET /api/clans/:clanId). */
data class ClanDetails(
    val id: String,
    val name: String,
    val tag: String,
    val description: String?,
    val avatarUrl: String?,
    val capacity: Int,
    val createdAt: String,
    val members: List<ClanMemberInfo>,
)

/** یک ردیف از لیدربرد هفتگی کلن‌ها (GET /api/clans/leaderboard/weekly). */
data class ClanWeeklyLeaderboardEntry(
    val rank: Int,
    val clanId: String,
    val name: String,
    val tag: String,
    val avatarUrl: String?,
    val score: Int,
)

data class ClanWeeklyLeaderboard(
    val weekStart: String,
    val entries: List<ClanWeeklyLeaderboardEntry>,
)

/** امتیاز هفتگی جاری یک کلن خاص (GET /api/clans/:clanId/weekly-score). */
data class ClanWeeklyScore(
    val weekStart: String,
    val score: Int,
)