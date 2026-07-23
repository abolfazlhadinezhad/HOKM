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

    // پرچم ساده‌ی (نه StateFlow) داخلی - برخلاف _uiState.isJoined که فقط *بعد*
    // از برگشتن کامل نتیجه‌ی voiceJoin() ست می‌شه، این پرچم همون خط اول
    // joinVoice() (قبل از هر suspend call ای) true می‌شه. علتش رفع یک race
    // condition جدیه: بین لحظه‌ای که voiceJoin() باعث می‌شه سرور به بقیه
    // voice:peer_joined بفرسته (یا حتی زودتر از اون، وقتی connectToExistingParticipants
    // خودش داره برای اعضای موجود offer می‌فرسته و ممکنه فوراً answer برگرده)
    // و لحظه‌ای که _uiState.isJoined واقعاً true می‌شد، هر voicePeerJoined یا
    // voiceSignalReceived ای که می‌رسید - چون این دو Flow، SharedFlow بدون
    // replay هستن - برای همیشه گم می‌شد (نه فقط دیر پردازش می‌شد). نتیجه‌ی
    // عملی: توی روم‌های چندنفره که چند نفر تقریباً هم‌زمان وارد ویس می‌شن
    // (دقیقاً حالت رایج بین دو دست بازی)، بعضی PeerConnection ها برای همیشه
    // در حالت «منتظر پاسخ» می‌موندن و صدا بین اون دو نفر خاص هیچ‌وقت وصل
    // نمی‌شد - بدون هیچ خطای قابل‌مشاهده‌ای.
    private var isJoiningOrJoined = false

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
                    isJoiningOrJoined = false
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

        // یک peer جدید پیوست - اگه خودمون هم عضو ویس هستیم (یا همین الان داریم
        // join می‌شیم)، منتظر offer ازش می‌مونیم. از isJoiningOrJoined استفاده
        // می‌کنیم نه _uiState.value.isJoined - نگاه کن به توضیح بالای تعریف اون
        // پرچم برای دلیل (جلوگیری از race و گم‌شدن این رویداد).
        viewModelScope.launch {
            socketManager.voicePeerJoined.collect { participant ->
                if (isJoiningOrJoined) {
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

        // پیام سیگنالینگ WebRTC از یک peer دیگه. از isJoiningOrJoined استفاده
        // می‌کنیم نه _uiState.value.isJoined - این مهم‌ترین جای وجود این پرچمه:
        // درست همین‌جا بود که offer/answer اعضای موجود، وسط خودِ
        // connectToExistingParticipants (یعنی قبل از این‌که isJoined ست بشه)
        // می‌رسید و بی‌صدا دور ریخته می‌شد.
        viewModelScope.launch {
            socketManager.voiceSignalReceived.collect { event ->
                if (isJoiningOrJoined) {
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

        // باید همین‌جا (قبل از هر suspend call ای) true بشه، نه بعد از برگشتن
        // نتیجه‌ی voiceJoin() - وگرنه هر voice:peer_joined یا voice:signal ای
        // که همون وسط برسه بی‌صدا دور ریخته می‌شه (نگاه کن به توضیح تعریف
        // isJoiningOrJoined بالا).
        isJoiningOrJoined = true
        _uiState.update { it.copy(isConnecting = true, errorMessage = null) }
        viewModelScope.launch {
            try {
                voiceChatManager.startLocalAudio()
                val result = socketManager.voiceJoin()
                voiceChatManager.connectToExistingParticipants(result)
                _uiState.update { it.copy(isJoined = true, isConnecting = false) }
            } catch (e: Exception) {
                isJoiningOrJoined = false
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
        isJoiningOrJoined = false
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