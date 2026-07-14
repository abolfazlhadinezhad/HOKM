package com.hokm.platform.domain

/**
 * یک پیام چت پایدار (DIRECT یا CLAN) - همون شکل خامی که هم از REST تاریخچه
 * و هم از رویدادهای سوکت chat:direct_message/chat:clan_message می‌آد.
 * نکته‌ی مهم: بک‌اند نام فرستنده رو داخل خودِ پیام برنمی‌گردونه (فقط senderId) -
 * senderDisplayName اینجا سمت کلاینت از لیست دوستان/اعضای کلن resolve می‌شه.
 */
data class ChatMessage(
    val id: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
    val isMine: Boolean,
    val senderDisplayName: String?,
)

/** یک ردیف از لیست مکالمات خصوصی اخیر (GET /api/chat/direct). */
data class DirectConversationSummary(
    val userId: String,
    val username: String?,
    val displayName: String?,
    val avatarUrl: String?,
    val lastMessage: String,
    val lastMessageAt: String,
    val lastMessageBySelf: Boolean,
)

/**
 * یک پیام چت داخل بازی - ephemeral (فقط در Redis سمت سرور، تا تموم‌شدن room).
 * بر‌خلاف ChatMessage بالا، این یکی خودش displayName فرستنده رو همراه داره.
 */
data class GameChatMessage(
    val seat: Int,
    val userId: String,
    val displayName: String?,
    val body: String,
    val createdAt: String,
    val isMine: Boolean,
)