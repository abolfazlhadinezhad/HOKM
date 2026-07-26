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

/**
 * شکل واقعی خروجی friend.service.js برای درخواست‌های دوستی (incoming/outgoing) - flat،
 * نه ردیف خام Prisma. سرور خودش این مپ رو انجام می‌ده (نگاه کن به listIncomingRequests/
 * listOutgoingRequests در friend.service.js)، پس فیلدهای این DTO باید دقیقاً با اون یکی باشه؛
 * وگرنه id/sender/receiver توی JSON پیدا نمی‌شن و مقداردهی‌شون null می‌مونه.
 */
data class FriendRequestDto(
    val requestId: String,
    val userId: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val createdAt: String,
)

/**
 * شکل خروجی sendFriendRequest/respondToFriendRequest در friend.service.js: اونجا
 * ردیف خام Prisma برگردونده می‌شه (id/senderId/receiverId/status/...)، نه شکل flat
 * که در FriendRequestDto بالا داریم. فعلاً Android این فیلد request رو اصلاً نمی‌خونه
 * (فقط برای side-effect صداش می‌زنه و بعد لیست‌ها رو دوباره fetch می‌کنه)، پس همه‌چیز
 * اینجا nullable/پیش‌فرض هست تا اگه یه روز خونده شد، کرش نکنه.
 */
data class RawFriendRequestDto(
    val id: String? = null,
    val senderId: String? = null,
    val receiverId: String? = null,
    val status: String? = null,
    val createdAt: String? = null,
    val respondedAt: String? = null,
)

data class SendFriendRequestBody(val receiverId: String)
data class SendFriendRequestResponse(val request: RawFriendRequestDto? = null, val autoAccepted: Boolean? = null)
data class RespondFriendRequestResponse(val request: RawFriendRequestDto? = null)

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