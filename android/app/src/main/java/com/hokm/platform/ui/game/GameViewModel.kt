package com.hokm.platform.ui.game

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.data.socket.TrickResultEvent
import com.hokm.platform.domain.GameState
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

    fun disconnect() {
        socketManager.disconnect()
    }
}
