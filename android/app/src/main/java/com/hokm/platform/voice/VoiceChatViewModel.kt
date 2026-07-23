package com.hokm.platform.voice

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.VoiceChatUiState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * ViewModel مشترک منطق ویس‌چت - فاز ۱۲. هم RoomScreen (پنجره‌ی LOBBY) و هم
 * GameScreen (پنجره‌های BETWEEN_ROUNDS/MATCH_OVER) از همین یک کلاس استفاده
 * می‌کنن، چون رفتار (گوش‌دادن به SocketManager، مدیریت VoiceChatManager،
 * درخواست میکروفون) کاملاً یکیه - فقط UI اطرافش (کجا نمایش داده بشه) فرق داره.
 *
 * این ViewModel *خودش* هیچ‌وقت خودکار voice:join نمی‌زنه - همیشه با اکشن
 * کاربر (زدن دکمه‌ی میکروفون) شروع می‌شه؛ ورودی صوت بدون اجازه‌ی صریح کاربر
 * فعال نمی‌شه، حتی وقتی پنجره باز باشه.
 */
class VoiceChatViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager
    private val voiceChatManager = app.container.voiceChatManager

    private val _uiState = MutableStateFlow(VoiceChatUiState())
    val uiState: StateFlow<VoiceChatUiState> = _uiState

    init {
        // پنجره‌ی ویس این room همین الان باز/بسته شد (سرور تعیین می‌کنه).
        viewModelScope.launch {
            socketManager.voiceWindow.collect { windowEvent ->
                val wasOpen = _uiState.value.windowOpen
                val isNowOpen = windowEvent != null

                _uiState.update {
                    it.copy(
                        windowOpen = isNowOpen,
                        windowReason = windowEvent?.reason,
                        windowDurationMs = windowEvent?.durationMs,
                    )
                }

                // اگه پنجره بسته شد در حالی که ما عضو ویس بودیم، سمت کلاینت هم
                // باید خودمون رو «خارج‌شده» علامت بزنیم - سرور از قبل با
                // voice:peer_left به بقیه اطلاع داده و PeerConnection ها رو
                // (سمت اونا) بسته، ولی سمت خودمون هم باید WebRTC رو پاک کنیم.
                if (wasOpen && !isNowOpen) {
                    voiceChatManager.leaveAll()
                    _uiState.update {
                        it.copy(isJoined = false, isConnecting = false, participants = emptyList())
                    }
                }
            }
        }

        // لیست شرکت‌کنندگان کانال ویس به‌روز شد (join/leave/mute جدید).
        viewModelScope.launch {
            socketManager.voiceParticipants.collect { participants ->
                _uiState.update { it.copy(participants = participants) }
            }
        }

        // یک peer جدید پیوست - اگه خودمون هم عضو ویس هستیم، منتظر offer ازش می‌مونیم.
        viewModelScope.launch {
            socketManager.voicePeerJoined.collect { participant ->
                if (_uiState.value.isJoined) {
                    voiceChatManager.onPeerJoined(participant.userId)
                }
            }
        }

        // یک peer خارج شد - اتصال WebRTC مربوطه رو ببند.
        viewModelScope.launch {
            socketManager.voicePeerLeft.collect { userId ->
                voiceChatManager.onPeerLeft(userId)
            }
        }

        // پیام سیگنالینگ WebRTC از یک peer دیگه.
        viewModelScope.launch {
            socketManager.voiceSignalReceived.collect { event ->
                if (_uiState.value.isJoined) {
                    voiceChatManager.onSignalReceived(event.fromUserId, event.signal)
                }
            }
        }

        // نشانگر «در حال صحبت» یک peer دیگه - state خودِ participants از سرور
        // (voice:participants) هم همین رو داره، ولی اون فقط بعد از broadcast
        // کامل به‌روز می‌شه؛ این رویداد جدا برای واکنش فوری‌تر UI (مثلاً هایلایت
        // لحظه‌ای دور آواتار) استفاده می‌شه.
        viewModelScope.launch {
            socketManager.voicePeerSpeaking.collect { (userId, speaking) ->
                _uiState.update { state ->
                    state.copy(
                        participants = state.participants.map { p ->
                            if (p.userId == userId) p.copy(speaking = speaking) else p
                        },
                    )
                }
            }
        }
    }

    /**
     * کاربر دکمه‌ی میکروفون رو زد و می‌خواد وارد کانال ویس بشه. باید *بعد* از
     * گرفتن مجوز RECORD_AUDIO از UI صدا زده بشه (این تابع خودش مجوز چک نمی‌کنه
     * چون درخواست مجوز باید از یک Activity/Composable انجام بشه، نه ViewModel).
     */
    fun joinVoice() {
        if (_uiState.value.isJoined || _uiState.value.isConnecting) return

        _uiState.update { it.copy(isConnecting = true, errorMessage = null) }
        viewModelScope.launch {
            try {
                voiceChatManager.startLocalAudio()
                val result = socketManager.voiceJoin()
                voiceChatManager.connectToExistingParticipants(result)
                _uiState.update { it.copy(isJoined = true, isConnecting = false) }
            } catch (e: Exception) {
                voiceChatManager.leaveAll()
                _uiState.update {
                    it.copy(isConnecting = false, isJoined = false, errorMessage = e.message ?: "اتصال به ویس‌چت ناموفق بود")
                }
            }
        }
    }

    /** کاربر آگاهانه از کانال ویس خارج شد (بدون ترک room). */
    fun leaveVoice() {
        if (!_uiState.value.isJoined) return
        socketManager.voiceLeave()
        voiceChatManager.leaveAll()
        _uiState.update { it.copy(isJoined = false, isSelfMuted = false, isSelfSpeaking = false) }
    }

    /** دکمه‌ی میوت/آنمیوت میکروفون خودمون. */
    fun toggleMute() {
        val newMuted = !_uiState.value.isSelfMuted
        voiceChatManager.setMicMuted(newMuted)
        socketManager.voiceMute(newMuted)
        _uiState.update { it.copy(isSelfMuted = newMuted) }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    override fun onCleared() {
        super.onCleared()
        // توجه: اینجا voiceChatManager.release() صدا زده نمی‌شه (فقط leaveAll
        // غیرمستقیم از طریق observer های بالا، وقتی پنجره بسته بشه) چون
        // VoiceChatManager یک singleton سطح اپه (در AppContainer) و ممکنه
        // بلافاصله بعد از این (مثلاً موقع ناوبری RoomScreen -> GameScreen)
        // یک VoiceChatViewModel دیگه بخواد ازش استفاده کنه. اگه کاربر واقعاً
        // وسط تماس بود و از صفحه خارج شد (نه با دکمه‌ی leave)، بهتره اتصال
        // برای لحظه‌ای که صفحه‌ی بعدی بالا میاد زنده بمونه، نه این‌که قطع بشه.
    }
}
