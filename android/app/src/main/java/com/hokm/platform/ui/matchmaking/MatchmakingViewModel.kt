package com.hokm.platform.ui.matchmaking

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.QueueStatus
import com.hokm.platform.domain.QueueType
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/**
 * وضعیت این ViewModel برای صفحه‌ی جست‌وجوی matchmaking (نگاه کن به
 * MatchmakingScreen.kt). چرخه‌ی عمر:
 *   Idle → (joinQueue) → Searching → (matchmaking:match_found از سوکت) → MatchFound
 * اگه کاربر لغو کنه یا خطایی برسه، به Idle/Error برمی‌گردیم.
 */
sealed class MatchmakingUiState {
    data object Idle : MatchmakingUiState()
    data class Searching(val status: QueueStatus?) : MatchmakingUiState()
    data class MatchFound(val roomId: String) : MatchmakingUiState()
    data class Error(val message: String) : MatchmakingUiState()
}

class MatchmakingViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager

    private val _uiState = MutableStateFlow<MatchmakingUiState>(MatchmakingUiState.Idle)
    val uiState: StateFlow<MatchmakingUiState> = _uiState

    var queueType by mutableStateOf(QueueType.CASUAL)
        private set

    private var pollingJob: kotlinx.coroutines.Job? = null

    init {
        // به‌محض این‌که سرور اعلام کرد گروه ۴نفره تشکیل شده، منتظر room:state
        // بمونیم (که بلافاصله بعد از matchmaking:match_found می‌رسه - نگاه کن به
        // notifyMatchFormed سمت سرور) تا roomId واقعی رو از اونجا برداریم.
        viewModelScope.launch {
            socketManager.matchmakingMatchFound.collect {
                val roomId = socketManager.roomState.value?.roomId
                if (roomId != null) {
                    stopPolling()
                    _uiState.value = MatchmakingUiState.MatchFound(roomId)
                }
            }
        }

        // احتیاطی: اگه به هر دلیل roomState دیرتر از matchmakingMatchFound برسه،
        // اینجا هم گوش می‌کنیم تا اگه هنوز تو حالت Searching بودیم، منتقل بشیم.
        viewModelScope.launch {
            socketManager.roomState.collect { state ->
                if (state != null && _uiState.value is MatchmakingUiState.Searching) {
                    stopPolling()
                    _uiState.value = MatchmakingUiState.MatchFound(state.roomId)
                }
            }
        }

        viewModelScope.launch {
            socketManager.errors.collect { message ->
                if (_uiState.value is MatchmakingUiState.Searching) {
                    stopPolling()
                    _uiState.value = MatchmakingUiState.Error(message)
                }
            }
        }
    }

    /**
     * وارد صف مربوطه می‌شه و شروع به poll دوره‌ای وضعیت صف می‌کنه (برای
     * نمایش مدت انتظار/موقعیت زنده در UI - سرور خودش رویداد push جداگانه‌ای
     * برای این تغییرات نمی‌فرسته، پس باید periodic بپرسیم).
     */
    fun joinQueue(type: QueueType) {
        queueType = type
        _uiState.value = MatchmakingUiState.Searching(null)

        viewModelScope.launch {
            try {
                socketManager.connect()
                socketManager.joinMatchmakingQueue(type)
                startPolling(type)
            } catch (e: Exception) {
                _uiState.value = MatchmakingUiState.Error(e.message ?: "خطا در پیوستن به صف")
            }
        }
    }

    private fun startPolling(type: QueueType) {
        stopPolling()
        pollingJob = viewModelScope.launch {
            while (true) {
                delay(1500)
                if (_uiState.value !is MatchmakingUiState.Searching) break
                try {
                    val status = socketManager.fetchQueueStatus(type)
                    if (_uiState.value is MatchmakingUiState.Searching) {
                        _uiState.value = MatchmakingUiState.Searching(status)
                    }
                } catch (_: Exception) {
                    // خطای موقت poll رو نادیده می‌گیریم - صف همچنان برقراره، فقط این
                    // یک به‌روزرسانی تایمر رو از دست می‌دیم.
                }
            }
        }
    }

    private fun stopPolling() {
        pollingJob?.cancel()
        pollingJob = null
    }

    /**
     * کاربر دکمه‌ی «لغو جست‌وجو» رو زده - از صف خارج می‌شه و به حالت Idle برمی‌گرده.
     */
    fun cancelSearch() {
        stopPolling()
        socketManager.leaveMatchmakingQueue(queueType)
        _uiState.value = MatchmakingUiState.Idle
    }

    override fun onCleared() {
        super.onCleared()
        stopPolling()
    }
}
