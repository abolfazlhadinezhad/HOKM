package com.hokm.platform.ui.game

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.data.socket.HakemRevealEvent
import com.hokm.platform.data.socket.RoundOverEvent
import com.hokm.platform.data.socket.TrickResultEvent
import com.hokm.platform.domain.GameState
import com.hokm.platform.domain.MatchResult
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch

class GameViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager

    private val _gameState = MutableStateFlow<GameState?>(null)
    val gameState: StateFlow<GameState?> = _gameState

    // پیوندهای یک‌باره‌ی UI: نتیجه‌ی دست (برای تحریک انیمیشن جمع‌کردن کارت‌ها) و پیام خطا
    private val _trickResult = MutableSharedFlow<TrickResultEvent>()
    val trickResult: SharedFlow<TrickResultEvent> = _trickResult.asSharedFlow()

    // شروع بازی/دور همراه با جزئیات پخش برای انیمیشن تعیین حاکم (نگاه کن به
    // HakemRevealEvent) - از دور دوم به بعد revealSequence خالیه و UI باید
    // انیمیشن رو رد کنه.
    private val _hakemReveal = MutableSharedFlow<HakemRevealEvent>()
    val hakemReveal: SharedFlow<HakemRevealEvent> = _hakemReveal.asSharedFlow()

    // پایان یک دور (ست) - سرور خودش ~۱ ثانیه بعد دور بعدی رو خودکار شروع می‌کنه؛
    // این فقط برای نمایش موقت یک overlay «نتیجه‌ی دور» استفاده می‌شه.
    private val _roundOver = MutableSharedFlow<RoundOverEvent>()
    val roundOver: SharedFlow<RoundOverEvent> = _roundOver.asSharedFlow()

    // پایان کل بازی (match) - یک تیم به ۷ ست رسیده؛ دیگه دور جدیدی شروع نمی‌شه.
    private val _matchOver = MutableSharedFlow<MatchResult>()
    val matchOver: SharedFlow<MatchResult> = _matchOver.asSharedFlow()

    private val _errorMessage = MutableSharedFlow<String>()
    val errorMessage: SharedFlow<String> = _errorMessage.asSharedFlow()

    init {
        viewModelScope.launch {
            socketManager.gameState.collect { state ->
                _gameState.value = state
            }
        }
        viewModelScope.launch {
            socketManager.trickResult.collect { event ->
                _trickResult.emit(event)
            }
        }
        viewModelScope.launch {
            socketManager.hakemReveal.collect { event ->
                _hakemReveal.emit(event)
            }
        }
        viewModelScope.launch {
            socketManager.roundOver.collect { event ->
                _roundOver.emit(event)
            }
        }
        viewModelScope.launch {
            socketManager.matchOver.collect { event ->
                _matchOver.emit(event)
            }
        }
        viewModelScope.launch {
            socketManager.errors.collect { message ->
                _errorMessage.emit(message)
            }
        }
    }

    fun connectToGame(roomId: String) {
        viewModelScope.launch {
            socketManager.connect()
        }
    }

    fun chooseHokm(suit: String) {
        viewModelScope.launch {
            socketManager.chooseHokm(suit)
        }
    }

    fun playCard(cardId: String) {
        val state = _gameState.value ?: return
        // اعتبارسنجی محلی سریع قبل از ارسال به سرور - تجربه‌ی کاربری بهتر (بدون رفت‌وبرگشت شبکه)
        if (!state.isMyTurn) return
        if (cardId !in state.playableCardIds()) {
            viewModelScope.launch {
                _errorMessage.emit("باید از خال درخواستی بازی کنید")
            }
            return
        }
        viewModelScope.launch {
            socketManager.playCard(cardId)
        }
    }

    fun leaveGame() {
        socketManager.leaveRoom()
        _gameState.value = null
    }

    /**
     * seat خودمون رو برمی‌گردونه، با اولویت gameState.yourSeat؛ اگه هنوز game:state
     * نرسیده باشه (مثلاً درست بعد از game:started، چون سرور همیشه game:started رو
     * *قبل* از game:state می‌فرسته)، به روی roomState.yourSeat که زودتر پر می‌شه
     * برمی‌گرده - وگرنه انیمیشن تعیین حاکم موقعیت صندلی‌ها رو اشتباه محاسبه می‌کنه.
     */
    fun resolveYourSeat(): Int {
        val fromGameState = _gameState.value?.yourSeat
        if (fromGameState != null && fromGameState >= 0) return fromGameState
        return socketManager.roomState.value?.yourSeat ?: -1
    }

    fun disconnect() {
        socketManager.disconnect()
    }
}
