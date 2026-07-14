package com.hokm.platform.domain

/**
 * یک دعوت مستقیم به یک room - چه دعوتی که خودمون فرستادیم (نیازی به این کلاس
 * نداره، فقط ack ساده کافیه)، چه دعوتی که real-time دریافت کردیم (رویداد
 * سوکت room:invite_received - نگاه کن به invite.service.js#inviteFriendToRoom).
 */
data class RoomInvite(
    val roomId: String,
    val inviteCode: String,
    val mode: String,
    val fromUserId: String,
    val fromDisplayName: String?,
    val sentAt: String,
)