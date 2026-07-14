package com.hokm.platform.ui.chat

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.GameChatMessage
import kotlinx.coroutines.launch

/**
 * ViewModel چت داخل یک room (چه در حال انتظار، چه در حال بازی) - رویداد
 * سوکت chat:game_send/chat:game_message (نگاه کن به chat.service.js#sendGameMessage).
 * برخلاف چت خصوصی/کلن هیچ تاریخچه‌ای از REST نمی‌آد (پیام‌ها ephemeral و فقط
 * در Redis سمت سرورن و بک‌اند فعلاً هیچ endpoint/رویدادی برای گرفتن تاریخچه‌شون
 * expose نکرده) - پس این ViewModel فقط پیام‌هایی که از لحظه‌ی start() به بعد
 * real-time می‌رسن رو نگه می‌داره. یک instance مشترک بین RoomScreen و GameScreen
 * نیست (هر Composable خودش viewModel() جدا می‌گیره)، پس با رفتن از اتاق انتظار
 * به صفحه‌ی بازی، تاریخچه‌ی چت پاک می‌شه - محدودیت قابل‌قبول چون خودِ سرور هم
 * تاریخچه‌ی قابل‌بازیابی نگه نمی‌داره.
 */
class GameChatViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager

    var messages by mutableStateOf<List<GameChatMessage>>(emptyList())
        private set

    /** تعداد پیام‌های نخونده - وقتی دیالوگ چت بازه صفره، وقتی بسته‌ست با هر پیام جدید زیاد می‌شه. */
    var unreadCount by mutableStateOf(0)
        private set

    var isSending by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    private var listenerStarted = false
    private var dialogOpen = false

    fun start() {
        if (listenerStarted) return
        listenerStarted = true
        viewModelScope.launch {
            socketManager.gameChatMessage.collect { message ->
                messages = messages + message
                if (!dialogOpen) unreadCount += 1
            }
        }
    }

    /** دیالوگ چت باز شد - بج نخونده‌ها صفر می‌شه. */
    fun onDialogOpened() {
        dialogOpen = true
        unreadCount = 0
    }

    fun onDialogClosed() {
        dialogOpen = false
    }

    fun sendMessage(body: String) {
        val trimmed = body.trim()
        if (trimmed.isBlank() || isSending) return

        viewModelScope.launch {
            isSending = true
            errorMessage = null
            try {
                socketManager.sendGameChatMessage(trimmed)
                // نیازی به echo محلی نیست - بک‌اند broadcast این پیام رو به همه‌ی
                // سوکت‌های room از جمله خودِ فرستنده می‌فرسته (نگاه کن به
                // socketHandler.js#chat:game_send).
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ارسال پیام"
            } finally {
                isSending = false
            }
        }
    }

    fun dismissError() {
        errorMessage = null
    }
}