package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.ChatApi
import com.hokm.platform.data.remote.ChatMessageDto
import com.hokm.platform.data.remote.DirectConversationDto
import com.hokm.platform.domain.ChatMessage
import com.hokm.platform.domain.DirectConversationSummary

class ChatRepository(private val chatApi: ChatApi) {

    suspend fun listRecentConversations(): List<DirectConversationSummary> =
        chatApi.listRecentConversations().conversations.map { it.toDomain() }

    /**
     * تاریخچه‌ی چت خصوصی با یک نفر. چون مکالمه‌ی دونفره‌ست، نیازی به نقشه‌ی
     * resolve کردن اسم نیست - یا خودمونیم یا طرف مقابل.
     */
    suspend fun getDirectHistory(
        otherUserId: String,
        myUserId: String,
        myDisplayName: String?,
        otherDisplayName: String?,
    ): List<ChatMessage> {
        return chatApi.getDirectHistory(otherUserId).messages.map { dto ->
            dto.toDomain(
                myUserId = myUserId,
                displayNameResolver = { senderId ->
                    if (senderId == myUserId) myDisplayName else otherDisplayName
                },
            )
        }
    }

    /**
     * تاریخچه‌ی چت کلن. چون ممکنه چند نفر پیام داده باشن، یک نقشه‌ی
     * userId→displayName (مثلاً از لیست اعضای کلن) برای resolve کردن گرفته می‌شه.
     */
    suspend fun getClanHistory(
        clanId: String,
        myUserId: String,
        memberNames: Map<String, String>,
    ): List<ChatMessage> {
        return chatApi.getClanHistory(clanId).messages.map { dto ->
            dto.toDomain(myUserId = myUserId, displayNameResolver = { senderId -> memberNames[senderId] })
        }
    }
}

private fun ChatMessageDto.toDomain(myUserId: String, displayNameResolver: (String) -> String?) = ChatMessage(
    id = id,
    senderId = senderId,
    body = body,
    createdAt = createdAt,
    isMine = senderId == myUserId,
    senderDisplayName = displayNameResolver(senderId),
)

private fun DirectConversationDto.toDomain() = DirectConversationSummary(
    userId = userId,
    username = username,
    displayName = displayName,
    avatarUrl = avatarUrl,
    lastMessage = lastMessage,
    lastMessageAt = lastMessageAt,
    lastMessageBySelf = lastMessageBySelf,
)