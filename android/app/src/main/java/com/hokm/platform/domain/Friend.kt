package com.hokm.platform.domain

/** یک دوست موجود در لیست دوستان کاربر (خروجی GET /api/friends). */
data class Friend(
    val friendshipId: String,
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val since: String,
    val lastLoginAt: String?,
)

/** وضعیت رابطه‌ی کاربر جاری با یک نتیجه‌ی جست‌وجو. */
enum class RelationshipStatus { NONE, FRIENDS, REQUEST_SENT, REQUEST_RECEIVED }

/** یک نتیجه‌ی جست‌وجوی کاربر بر اساس username (خروجی GET /api/friends/search). */
data class UserSearchResult(
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val lastLoginAt: String?,
    val relationship: RelationshipStatus,
    val incomingRequestId: String?,
)

/** جهت یک درخواست دوستی نسبت به کاربر جاری. */
enum class FriendRequestDirection { INCOMING, OUTGOING }

/**
 * یک درخواست دوستی (دریافتی یا ارسالی). username/displayName همیشه مربوط به
 * «طرف مقابل» کاربر جاریه - یعنی برای INCOMING یعنی فرستنده، برای OUTGOING یعنی گیرنده.
 */
data class FriendRequestInfo(
    val requestId: String,
    val direction: FriendRequestDirection,
    val otherUserId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val createdAt: String,
)

/** اعلان real-time «یک درخواست دوستی جدید برات اومد» (رویداد سوکت friend:request_received). */
data class FriendRequestReceivedEvent(
    val requestId: String,
    val fromUserId: String,
    val fromUsername: String,
)

/** اعلان real-time «درخواستت قبول/رد شد». */
data class FriendResponseEvent(
    val accepted: Boolean,
    val byUserId: String,
    val byUsername: String?,
)

/** اعلان real-time «دوست جدید» - وقتی درخواست معکوس خودکار قبول شده (نگاه کن به friend.service.js). */
data class NewFriendEvent(
    val friendUserId: String,
    val friendUsername: String?,
)