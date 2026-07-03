package com.hokm.platform.ui.game

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.GameState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class GameViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager

    private val _gameState = MutableStateFlow<GameState?>(null)
    val gameState: StateFlow<GameState?> = _gameState

    init {
        viewModelScope.launch {
            socketManager.gameState.collect { state ->
                _gameState.value = state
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
