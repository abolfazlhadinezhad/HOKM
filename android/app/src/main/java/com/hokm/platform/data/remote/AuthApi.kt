package com.hokm.platform.data.remote

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST

data class GuestLoginRequest(val deviceId: String)
data class GuestLoginResponse(
    val user: UserResponse,
    val accessToken: String,
    val refreshToken: String,
)

data class LinkPhoneRequest(val phoneNumber: String, val code: String)
data class LinkPhoneResponse(val user: UserResponse)

data class RequestOtpRequest(val phoneNumber: String)
data class RequestOtpResponse(val message: String, val expiresInSeconds: Int)

data class VerifyOtpRequest(val phoneNumber: String, val code: String)
data class VerifyOtpResponse(
    val isNewUser: Boolean,
    val user: UserResponse,
    val accessToken: String,
    val refreshToken: String,
)

data class UserResponse(
    val id: String,
    val username: String,
    val phoneNumber: String?,
    val isGuest: Boolean = false,
)

data class RefreshRequest(val refreshToken: String)
data class RefreshResponse(val accessToken: String, val refreshToken: String)

data class LogoutRequest(val refreshToken: String)
data class LogoutResponse(val message: String)

data class MeResponse(val user: MeUser)

data class MeUser(
    val id: String,
    val username: String,
    val phoneNumber: String?,
    val isGuest: Boolean = false,
    val createdAt: String?,
    val profile: Any?,
    val currencyWallet: Any?,
)

interface AuthApi {
    @POST("auth/guest")
    suspend fun guestLogin(@Body request: GuestLoginRequest): GuestLoginResponse

    @POST("auth/link-phone")
    suspend fun linkPhone(@Body request: LinkPhoneRequest): LinkPhoneResponse

    @POST("auth/request-otp")
    suspend fun requestOtp(@Body request: RequestOtpRequest): RequestOtpResponse

    @POST("auth/verify-otp")
    suspend fun verifyOtp(@Body request: VerifyOtpRequest): VerifyOtpResponse

    @POST("auth/refresh")
    suspend fun refresh(@Body request: RefreshRequest): RefreshResponse

    @POST("auth/logout")
    suspend fun logout(@Body request: LogoutRequest): LogoutResponse

    @GET("auth/me")
    suspend fun me(): MeResponse
}
