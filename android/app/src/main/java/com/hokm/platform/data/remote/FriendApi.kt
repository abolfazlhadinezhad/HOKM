package com.hokm.platform.data.remote

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

// ============================================================================
// DTOs - دقیقاً معادل خروجی JSON کنترلرهای src/controllers/friend.controller.js
// ============================================================================

data class FriendUserRefDto(
    val id: String,
    val username: String,
    val profile: FriendProfileRefDto?,
)

data class FriendProfileRefDto(
    val displayName: String?,
    val avatarUrl: String?,
)

/** یک ردیف خام FriendRequest همراه با include سمت سرور (sender یا receiver). */
data class FriendRequestDto(
    val id: String,
    val senderId: String,
    val receiverId: String,
    val status: String,
    val createdAt: String,
    val respondedAt: String?,
    val sender: FriendUserRefDto? = null,
    val receiver: FriendUserRefDto? = null,
)

data class SendFriendRequestBody(val receiverId: String)
data class SendFriendRequestResponse(val request: FriendRequestDto, val autoAccepted: Boolean? = null)
data class RespondFriendRequestResponse(val request: FriendRequestDto)

data class FriendDto(
    val friendshipId: String,
    val since: String,
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val lastLoginAt: String?,
)

data class FriendsListResponse(val friends: List<FriendDto>)
data class FriendRequestsListResponse(val requests: List<FriendRequestDto>)

data class BlockUserBody(val userId: String)

/** یک نتیجه‌ی جست‌وجوی کاربر بر اساس username (خروجی GET /api/friends/search). */
data class UserSearchResultDto(
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val lastLoginAt: String?,
    /** یکی از: NONE, FRIENDS, REQUEST_SENT, REQUEST_RECEIVED */
    val relationship: String,
    val incomingRequestId: String?,
)

data class UserSearchResponse(val users: List<UserSearchResultDto>)

interface FriendApi {
    /** GET /api/friends/search?q=&limit= - جست‌وجوی کاربر بر اساس username */
    @GET("friends/search")
    suspend fun searchUsers(@Query("q") query: String, @Query("limit") limit: Int = 20): UserSearchResponse

    /** GET /api/friends - لیست کامل دوستان کاربر جاری */
    @GET("friends")
    suspend fun listFriends(): FriendsListResponse

    /** GET /api/friends/requests/incoming */
    @GET("friends/requests/incoming")
    suspend fun listIncomingRequests(): FriendRequestsListResponse

    /** GET /api/friends/requests/outgoing */
    @GET("friends/requests/outgoing")
    suspend fun listOutgoingRequests(): FriendRequestsListResponse

    /** POST /api/friends/requests - ارسال درخواست دوستی جدید */
    @POST("friends/requests")
    suspend fun sendFriendRequest(@Body body: SendFriendRequestBody): SendFriendRequestResponse

    /** POST /api/friends/requests/:requestId/accept */
    @POST("friends/requests/{requestId}/accept")
    suspend fun acceptFriendRequest(@Path("requestId") requestId: String): RespondFriendRequestResponse

    /** POST /api/friends/requests/:requestId/decline */
    @POST("friends/requests/{requestId}/decline")
    suspend fun declineFriendRequest(@Path("requestId") requestId: String): RespondFriendRequestResponse

    /** DELETE /api/friends/requests/:requestId - لغو یک درخواست ارسالی */
    @DELETE("friends/requests/{requestId}")
    suspend fun cancelFriendRequest(@Path("requestId") requestId: String)

    /** DELETE /api/friends/:friendUserId - حذف یک دوست */
    @DELETE("friends/{friendUserId}")
    suspend fun removeFriend(@Path("friendUserId") friendUserId: String)

    /** POST /api/friends/block */
    @POST("friends/block")
    suspend fun blockUser(@Body body: BlockUserBody)
}