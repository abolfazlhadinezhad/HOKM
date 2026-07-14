package com.hokm.platform.data.remote

import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

// ============================================================================
// DTOs - دقیقاً معادل خروجی JSON src/controllers/chat.controller.js
// این کنترلر فقط برای خوندن تاریخچه‌ست؛ ارسال واقعی پیام از طریق سوکت انجام
// می‌شه (SocketManager.sendDirectMessage/sendClanMessage/sendGameChatMessage).
// ============================================================================

/** یک ردیف خام ChatMessage - نه DIRECT نه CLAN، نام فرستنده رو همراه نداره (فقط senderId). */
data class ChatMessageDto(
    val id: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
)

data class ChatHistoryResponse(val messages: List<ChatMessageDto>)

data class DirectConversationDto(
    val userId: String,
    val username: String?,
    val displayName: String?,
    val avatarUrl: String?,
    val lastMessage: String,
    val lastMessageAt: String,
    val lastMessageBySelf: Boolean,
)

data class ConversationsListResponse(val conversations: List<DirectConversationDto>)

interface ChatApi {
    /** GET /api/chat/direct - لیست مکالمات خصوصی اخیر */
    @GET("chat/direct")
    suspend fun listRecentConversations(@Query("limit") limit: Int = 30): ConversationsListResponse

    /** GET /api/chat/direct/:otherUserId?limit=&before= */
    @GET("chat/direct/{otherUserId}")
    suspend fun getDirectHistory(
        @Path("otherUserId") otherUserId: String,
        @Query("limit") limit: Int? = null,
        @Query("before") before: String? = null,
    ): ChatHistoryResponse

    /** GET /api/chat/clan/:clanId?limit=&before= */
    @GET("chat/clan/{clanId}")
    suspend fun getClanHistory(
        @Path("clanId") clanId: String,
        @Query("limit") limit: Int? = null,
        @Query("before") before: String? = null,
    ): ChatHistoryResponse
}