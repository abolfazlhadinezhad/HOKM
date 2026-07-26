package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.BlockUserBody
import com.hokm.platform.data.remote.FriendApi
import com.hokm.platform.data.remote.FriendDto
import com.hokm.platform.data.remote.FriendRequestDto
import com.hokm.platform.data.remote.SendFriendRequestBody
import com.hokm.platform.data.remote.UserSearchResultDto
import com.hokm.platform.domain.Friend
import com.hokm.platform.domain.FriendRequestDirection
import com.hokm.platform.domain.FriendRequestInfo
import com.hokm.platform.domain.RelationshipStatus
import com.hokm.platform.domain.UserSearchResult

class FriendRepository(private val friendApi: FriendApi) {

    suspend fun searchUsers(query: String): List<UserSearchResult> {
        if (query.isBlank()) return emptyList()
        return friendApi.searchUsers(query.trim()).users.map { it.toDomain() }
    }

    suspend fun listFriends(): List<Friend> = friendApi.listFriends().friends.map { it.toDomain() }

    suspend fun listIncomingRequests(): List<FriendRequestInfo> =
        friendApi.listIncomingRequests().requests.map { it.toDomain(FriendRequestDirection.INCOMING) }

    suspend fun listOutgoingRequests(): List<FriendRequestInfo> =
        friendApi.listOutgoingRequests().requests.map { it.toDomain(FriendRequestDirection.OUTGOING) }

    suspend fun sendFriendRequest(receiverId: String) {
        friendApi.sendFriendRequest(SendFriendRequestBody(receiverId))
    }

    suspend fun acceptRequest(requestId: String) {
        friendApi.acceptFriendRequest(requestId)
    }

    suspend fun declineRequest(requestId: String) {
        friendApi.declineFriendRequest(requestId)
    }

    suspend fun cancelRequest(requestId: String) {
        friendApi.cancelFriendRequest(requestId)
    }

    suspend fun removeFriend(friendUserId: String) {
        friendApi.removeFriend(friendUserId)
    }

    suspend fun blockUser(userId: String) {
        friendApi.blockUser(BlockUserBody(userId))
    }
}

private fun UserSearchResultDto.toDomain() = UserSearchResult(
    userId = userId,
    username = username,
    displayName = displayName,
    avatarUrl = avatarUrl,
    lastLoginAt = lastLoginAt,
    relationship = runCatching { RelationshipStatus.valueOf(relationship) }.getOrDefault(RelationshipStatus.NONE),
    incomingRequestId = incomingRequestId,
)

private fun FriendDto.toDomain() = Friend(
    friendshipId = friendshipId,
    userId = userId,
    username = username,
    displayName = displayName,
    avatarUrl = avatarUrl,
    since = since,
    lastLoginAt = lastLoginAt,
)

/**
 * بک‌اند خودش «طرف مقابل» رو resolve کرده (سمت سرور، در friend.service.js) و یک شکل
 * flat برمی‌گردونه - نه ردیف خام Prisma. پس دیگه نیازی به تشخیص sender/receiver اینجا نیست.
 */
private fun FriendRequestDto.toDomain(direction: FriendRequestDirection): FriendRequestInfo =
    FriendRequestInfo(
        requestId = requestId,
        direction = direction,
        otherUserId = userId,
        username = username,
        displayName = displayName,
        avatarUrl = avatarUrl,
        createdAt = createdAt,
    )