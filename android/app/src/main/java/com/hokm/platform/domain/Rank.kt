package com.hokm.platform.domain

import androidx.compose.ui.graphics.Color

/**
 * لیگ‌های رنک - همون enum RankTier سمت بک‌اند (schema.prisma).
 * ترتیب enum از پایین به بالا: BRONZE < SILVER < GOLD < DIAMOND < MASTER.
 */
enum class RankTier {
    BRONZE,
    SILVER,
    GOLD,
    DIAMOND,
    MASTER;

    /** نام فارسی لیگ برای نمایش در UI. */
    val displayName: String
        get() = when (this) {
            BRONZE -> "برنزی"
            SILVER -> "نقره‌ای"
            GOLD -> "طلایی"
            DIAMOND -> "الماس"
            MASTER -> "استاد"
        }

    /** رنگ نمایندهی هر لیگ - برای بج‌ها و پس‌زمینه‌ها. */
    val color: Color
        get() = when (this) {
            BRONZE -> Color(0xFFCD7F32)
            SILVER -> Color(0xFFAAB2BD)
            GOLD -> Color(0xFFF5C518)
            DIAMOND -> Color(0xFF5EEAD4)
            MASTER -> Color(0xFFEF4444)
        }

    companion object {
        /** پارس امن رشته‌ی خام سرور (مثلاً "GOLD") به enum؛ در صورت ناشناخته بودن BRONZE. */
        fun fromRaw(raw: String?): RankTier =
            entries.find { it.name == raw } ?: BRONZE
    }
}

/** اطلاعات فصل جاری. */
data class Season(
    val id: String,
    val name: String,
    val startDate: String?,
    val endDate: String?,
)

/**
 * خلاصه‌ی رتبه/آمار یک کاربر در فصل جاری - خروجی GET /api/rank/me و
 * GET /api/rank/users/:userId.
 */
data class RankSummary(
    val season: Season,
    val eloScore: Int,
    val tier: RankTier,
    val gamesPlayed: Int,
    val gamesWon: Int,
    val winRate: Double,
    val globalRank: Int?,
)

/** یک ردیف از لیدربرد (جهانی یا دوستان). */
data class LeaderboardEntry(
    val rank: Int,
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val eloScore: Int,
    val tier: RankTier,
    val gamesPlayed: Int,
    val gamesWon: Int,
    val isSelf: Boolean = false,
)

/** خروجی کامل یک لیدربرد (جهانی یا دوستان) به همراه اطلاعات فصل. */
data class Leaderboard(
    val season: Season,
    val entries: List<LeaderboardEntry>,
)

/**
 * تغییر امتیاز/لیگ یک بازیکن بعد از پایان یک بازی RANKED - قسمتی از
 * payload رویداد سوکت game:match_over (فیلد rankChanges).
 */
data class RankChange(
    val userId: String,
    val seat: Int,
    val team: Int,
    val didWin: Boolean,
    val eloBefore: Int,
    val eloAfter: Int,
    val eloChange: Int,
    val tierBefore: RankTier,
    val tierAfter: RankTier,
    val gamesPlayed: Int,
    val gamesWon: Int,
) {
    /** آیا این تغییر امتیاز باعث ارتقای لیگ شده (مثلاً از SILVER به GOLD). */
    val didPromote: Boolean get() = tierAfter.ordinal > tierBefore.ordinal

    /** آیا این تغییر امتیاز باعث سقوط لیگ شده. */
    val didDemote: Boolean get() = tierAfter.ordinal < tierBefore.ordinal
}
