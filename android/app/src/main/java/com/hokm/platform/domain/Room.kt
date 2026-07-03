package com.hokm.platform.domain

data class RoomInfo(
    val roomId: String,
    val inviteCode: String,
    val yourSeat: Int,
    val seats: List<SeatInfo>,
)

data class SeatInfo(
    val seat: Int,
    val userId: String?,
    val username: String?,
)

data class RoomStateUpdate(
    val roomId: String,
    val inviteCode: String,
    val yourSeat: Int,
    val seats: List<SeatInfo>,
    val gameStarted: Boolean = false,
)
