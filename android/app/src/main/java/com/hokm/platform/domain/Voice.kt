package com.hokm.platform.domain

/** دلیل باز بودن پنجره‌ی ویس‌چت این room همین الان - از voice:window_open سرور می‌آد. */
enum class VoiceWindowReason(val raw: String) {
    /** اتاق‌انتظار روم PRIVATE - تا وقتی حاکم دکمه‌ی «شروع بازی» رو بزنه باز می‌مونه. */
    LOBBY("LOBBY"),

    /** بین دو دور (ست) متوالی - سرور خودش بعد از ۱۰ ثانیه می‌بنددش. */
    BETWEEN_ROUNDS("BETWEEN_ROUNDS"),

    /** بعد از پایان کل بازی (match) - سرور خودش بعد از ۳۰ ثانیه می‌بنددش. */
    MATCH_OVER("MATCH_OVER");

    companion object {
        fun fromRaw(raw: String?): VoiceWindowReason? = entries.find { it.raw == raw }
    }
}

/** خروجی voice:window_open - پنجره‌ی ویس این room همین الان باز شده. */
data class VoiceWindowOpenEvent(
    val roomId: String,
    val reason: VoiceWindowReason?,
    /** null برای LOBBY (بسته‌شدنش صریحه، نه با تایمر)؛ برای بقیه عددیه (۱۰۰۰۰ یا ۳۰۰۰۰). */
    val durationMs: Long?,
)

/** یک سرور ICE (STUN یا TURN) - خروجی voice:join و GET /api/voice/ice-servers. */
data class VoiceIceServer(
    val urls: List<String>,
    val username: String? = null,
    val credential: String? = null,
)

/** یک شرکت‌کننده‌ی کانال صوتی - از voice:participants و پاسخ voice:join می‌آد. */
data class VoiceParticipant(
    val userId: String,
    val seat: Int,
    val muted: Boolean,
    val speaking: Boolean,
)

/** پیام سیگنالینگ WebRTC دریافتی (SDP offer/answer یا ICE candidate) از یک peer دیگه. */
data class VoiceSignalEvent(
    val fromUserId: String,
    /** خودِ payload سیگنال - ساختارش به type بستگی داره؛ رجوع کن به VoiceSignalPayload. */
    val signal: VoiceSignalPayload,
)

/**
 * محتوای یک پیام سیگنالینگ - یا SDP (offer/answer) یا یک ICE candidate.
 * این نوع صرفاً حامل داده‌ست؛ تفسیر و اعمالش (setRemoteDescription/addIceCandidate)
 * در VoiceChatManager انجام می‌شه.
 */
sealed class VoiceSignalPayload {
    data class Sdp(val type: String, val sdp: String) : VoiceSignalPayload()
    data class IceCandidate(val sdpMid: String?, val sdpMLineIndex: Int, val candidate: String) : VoiceSignalPayload()
}

/**
 * وضعیت کلی UI ویس‌چت که VoiceChatViewModel نگه می‌داره - یک StateFlow واحد
 * که هم RoomScreen (لابی) و هم GameScreen (بین دورها/پایان بازی) ازش
 * می‌خونن، چون منطق و state پشت هر دو دقیقاً یکی‌ست.
 */
data class VoiceChatUiState(
    /** آیا پنجره‌ی ویس همین الان باز است (سرور تعیین می‌کنه، نه کلاینت). */
    val windowOpen: Boolean = false,
    val windowReason: VoiceWindowReason? = null,
    /** فقط برای نمایش شمارش‌معکوس تقریبی - منبع حقیقت واقعی voice:window_closed سرور است. */
    val windowDurationMs: Long? = null,
    /** آیا کاربر خودش همین الان با میکروفون داخل کانال ویسه. */
    val isJoined: Boolean = false,
    /** آیا در حال اتصال (بعد از زدن دکمه، قبل از موفقیت permission+socket+webrtc) هستیم. */
    val isConnecting: Boolean = false,
    val isSelfMuted: Boolean = false,
    val isSelfSpeaking: Boolean = false,
    val participants: List<VoiceParticipant> = emptyList(),
    val errorMessage: String? = null,
)
