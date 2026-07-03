package com.hokm.platform.ui.room

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

data class RoomState(
    val roomId: String = "",
    val inviteCode: String = "",
    val yourSeat: Int = -1,
    val seats: List<SeatInfo> = emptyList(),
    val playerCount: Int = 0,
    val gameStarted: Boolean = false,
)

data class SeatInfo(
    val seat: Int,
    val username: String?,
    val isYou: Boolean,
)

class RoomViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager

    private val _roomState = MutableStateFlow<RoomState?>(null)
    val roomState: StateFlow<RoomState?> = _roomState

    var isLoading = false
        private set

    var errorMessage: String? = null
        private set

    init {
        viewModelScope.launch {
            socketManager.roomState.collect { state ->
                if (state != null) {
                    _roomState.value = RoomState(
                        roomId = state.roomId,
                        inviteCode = state.inviteCode,
                        yourSeat = state.yourSeat,
                        seats = state.seats.map { seat ->
                            SeatInfo(
                                seat = seat.seat,
                                username = seat.username,
                                isYou = seat.seat == state.yourSeat,
                            )
                        },
                        playerCount = state.seats.count { it.username != null },
                        gameStarted = false,
                    )
                }
            }
        }

        viewModelScope.launch {
            socketManager.gameStarted.collect { started ->
                if (started) {
                    _roomState.value = _roomState.value?.copy(gameStarted = true)
                }
            }
        }
    }

    fun joinRoom(roomId: String) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                socketManager.connect()
                socketManager.joinRoom(roomId = roomId)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در پیوستن به اتاق"
            } finally {
                isLoading = false
            }
        }
    }

    fun startGame() {
        viewModelScope.launch {
            try {
                socketManager.startGame()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در شروع بازی"
            }
        }
    }

    fun leaveRoom() {
        socketManager.leaveRoom()
        _roomState.value = null
    }
}
