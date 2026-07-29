package com.hokm.platform.ui.game

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.data.socket.TutorialCardPlayedEvent
import com.hokm.platform.domain.TutorialGameState
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch

/**
 * ویومدل صفحه‌ی آموزش (فاز ۱۵) - معادل GameViewModel ولی برای session جداگانه‌ی
 * آموزش. برخلاف GameViewModel، اینجا roomId/reconnect در کار نیست: هر بار وارد
 * این صفحه بشی یعنی یک session جدید (طبق طراحی عمدی «آموزش چیزی نیست که
 * پیشرفتش ارزش نگه‌داشتن داشته باشه» - نگاه کن به phase15-frontend-guide.md).
 */
class TutorialViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager

    val tutorialState: StateFlow<TutorialGameState?> = socketManager.tutorialState

    val cardPlayed: SharedFlow<TutorialCardPlayedEvent> = socketManager.tutorialCardPlayed

    // خطاهای مخصوص آموزش (WRONG_STEP، WRONG_CARD، ...) - این‌ها «فاجعه» نیستن،
    // فقط یعنی UI اجازه داده کاربر یک اکشن نامعتبر بفرسته؛ صفحه باید به‌جای
    // modal خطای عمومی، همون پیام رو به‌صورت hint داخلی نشون بده.
    private val _errorMessage = MutableSharedFlow<String>()
    val errorMessage: SharedFlow<String> = _errorMessage.asSharedFlow()

    init {
        viewModelScope.launch {
            socketManager.errors.collect { message ->
                _errorMessage.emit(message)
            }
        }
    }

    fun startTutorial() {
        viewModelScope.launch {
            try {
                socketManager.tutorialStart()
            } catch (e: Exception) {
                _errorMessage.emit(e.message ?: "اتصال به سرور برقرار نشد")
            }
        }
    }

    fun nextStep() {
        socketManager.tutorialNextStep()
    }

    fun chooseHokm(suit: String) {
        socketManager.tutorialChooseHokm(suit)
    }

    fun playCard(cardId: String) {
        val state = tutorialState.value ?: return
        if (!state.tutorial.isWaitingForUser) return
        socketManager.tutorialPlayCard(cardId)
    }

    /** خروج آگاهانه (دکمه‌ی «رد کردن آموزش» یا بازگشت). */
    fun exitTutorial() {
        socketManager.tutorialExit()
    }

    override fun onCleared() {
        super.onCleared()
        // خروج از صفحه (چه با دکمه‌ی برگشت سیستم، چه ناوبری) هم باید session
        // سرور رو پاک کنه - دقیقاً مثل exitTutorial، ولی برای مسیرهایی که از
        // خودِ UI صدا زده نمی‌شن (مثل سوایپ‌بک اندروید).
        socketManager.tutorialExit()
    }
}
