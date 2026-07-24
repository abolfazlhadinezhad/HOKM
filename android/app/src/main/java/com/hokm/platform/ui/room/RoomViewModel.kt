package com.hokm.platform.ui.room

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.Friend
import com.hokm.platform.domain.RoomStateUpdate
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
    val isBot: Boolean = false,
    val botDifficulty: String? = null,
)

class RoomViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val socketManager = app.container.socketManager
    private val friendRepository = app.container.friendRepository

    private val _roomState = MutableStateFlow<RoomState?>(
        socketManager.roomState.value?.toRoomState()?.copy(gameStarted = socketManager.gameStartedForCurrentRoom.value),
    )
    val roomState: StateFlow<RoomState?> = _roomState

    var isLoading by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    // =========================================================================
    // فاز ۱۱ - دعوت مستقیم دوست به این room (room:invite_friend)
    // =========================================================================

    var friends by mutableStateOf<List<Friend>>(emptyList())
        private set

    var isLoadingFriends by mutableStateOf(false)
        private set

    /** userId دوستی که همین الان دعوتش در حال ارساله - برای نمایش لودینگ فقط همون ردیف. */
    var invitingFriendId by mutableStateOf<String?>(null)
        private set

    var inviteFeedback by mutableStateOf<String?>(null)
        private set

    init {
        viewModelScope.launch {
            socketManager.roomState.collect { state ->
                if (state != null) {
                    // اگه قبلاً game:started دریافت شده، نباید یک room:state بعدی
                    // (مثلاً به‌خاطر reconnect بازیکن دیگه) این پرچم رو به false برگردونه.
                    val alreadyStarted = _roomState.value?.gameStarted == true
                    _roomState.value = state.toRoomState().copy(gameStarted = alreadyStarted)
                }
            }
        }

        // از gameStartedForCurrentRoom (StateFlow با replay) استفاده می‌کنیم نه فقط
        // gameStarted (SharedFlow بدون replay) - چون خصوصاً برای اتاق‌های matchmaking،
        // سرور ممکنه game:started رو *قبل* از این‌که این ViewModel (که بعد از ناوبری
        // ساخته می‌شه) فرصت subscribe کردن پیدا کنه بفرسته؛ SharedFlow اون رویداد رو
        // برای همیشه گم می‌کرد. StateFlow چون مقدار فعلی رو هم فوراً امیت می‌کنه،
        // این race از بین می‌ره.
        viewModelScope.launch {
            socketManager.gameStartedForCurrentRoom.collect { started ->
                if (started) {
                    // اگه هنوز room:state ای دریافت نشده (بعیده ولی ممکنه)، یک RoomState خالی
                    // با gameStarted=true می‌سازیم تا این event گم نشه؛ به‌محض رسیدن room:state
                    // بعدی، بقیه‌ی فیلدها با copy() تکمیل می‌شن (چون toRoomState همیشه gameStarted=false
                    // می‌ذاره، آن‌ران رو پایین override می‌کنیم - نگاه کن به کالکشن بالا).
                    _roomState.value = (_roomState.value ?: RoomState()).copy(gameStarted = true)
                }
            }
        }
    }

    private fun RoomStateUpdate.toRoomState(): RoomState {
        return RoomState(
            roomId = roomId,
            inviteCode = inviteCode,
            yourSeat = yourSeat,
            seats = seats.map { seat ->
                SeatInfo(
                    seat = seat.seat,
                    username = seat.username,
                    isYou = seat.seat == yourSeat,
                    isBot = seat.isBot,
                    botDifficulty = seat.botDifficulty,
                )
            },
            // صندلی «پرشده» رو با userId می‌سنجیم، نه username. قبلاً از
            // count { it.username != null } استفاده می‌شد، ولی برای صندلی‌های ربات
            // (mode=AI) سرور همیشه displayName/username رو null می‌فرسته - در نتیجه
            // playerCount هیچ‌وقت به ۴ نمی‌رسید و "بازی سریع با ربات" برای همیشه
            // روی «در حال آماده‌سازی میز...» گیر می‌کرد، چون شرط playerCount==4 در
            // RoomScreen هیچ‌وقت برقرار نمی‌شد. userId برای ربات‌ها هم پر می‌شه،
            // پس معیار درستِ «صندلی اشغال‌شده» همینه.
            playerCount = seats.count { it.userId != null },
            gameStarted = false,
        )
    }

    fun joinRoom(roomId: String) {
        // اگه از قبل (مثلاً بعد از room:create) توی همین روم هستیم، دوباره room:join
        // نفرست؛ چون بک‌اند خطای ALREADY_IN_ROOM برمی‌گردونه و state هیچ‌وقت درست نمیشه.
        // مستقیم از socketManager.roomState.value می‌خونیم (نه از _roomState محلی)
        // چون جمع‌آوری init با viewModelScope.launch شاید هنوز اجرا نشده باشه.
        if (socketManager.roomState.value?.roomId == roomId) return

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

    /**
     * یک صندلی خالی رو با ربات پر می‌کنه. فقط میزبان (seat 0) اجازه‌ی این کار
     * رو داره - بک‌اند هم همین قانون رو enforce می‌کنه، ولی چک سمت کلاینت هم
     * برای فیدبک فوری‌تر مفیده.
     */
    fun addBot(seat: Int, difficulty: String? = null) {
        viewModelScope.launch {
            errorMessage = null
            try {
                socketManager.addBotToSeat(seat, difficulty)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در افزودن ربات"
            }
        }
    }

    fun leaveRoom() {
        socketManager.leaveRoom()
        _roomState.value = null
    }

    /** لیست دوستان رو برای دیالوگ «دعوت دوست» می‌خونه. */
    fun loadFriends() {
        viewModelScope.launch {
            isLoadingFriends = true
            try {
                friends = friendRepository.listFriends()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت لیست دوستان"
            } finally {
                isLoadingFriends = false
            }
        }
    }

    /**
     * یک دوست رو مستقیم به این room دعوت می‌کنه (room:invite_friend). اگه دوست
     * آنلاین نباشه، دعوت گم می‌شه - بک‌اند فقط اگه واقعاً تحویل داده بشه
     * delivered=true برمی‌گردونه (نگاه کن به invite.service.js).
     */
    fun inviteFriend(friendUserId: String, friendDisplayName: String) {
        val roomId = _roomState.value?.roomId
        if (roomId.isNullOrBlank()) return

        viewModelScope.launch {
            invitingFriendId = friendUserId
            inviteFeedback = null
            try {
                val delivered = socketManager.inviteFriendToRoom(friendUserId, roomId)
                inviteFeedback = if (delivered) {
                    "دعوت برای $friendDisplayName ارسال شد"
                } else {
                    "$friendDisplayName الان آنلاین نیست - به‌جاش کد دعوت رو براش بفرست"
                }
            } catch (e: Exception) {
                inviteFeedback = e.message ?: "خطا در ارسال دعوت"
            } finally {
                invitingFriendId = null
            }
        }
    }

    fun dismissInviteFeedback() {
        inviteFeedback = null
    }
}