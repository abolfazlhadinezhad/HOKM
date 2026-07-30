package com.hokm.platform.data.socket

import android.util.Log
import com.hokm.platform.BuildConfig
import com.hokm.platform.domain.CoinReward
import com.hokm.platform.domain.FriendRequestReceivedEvent
import com.hokm.platform.domain.FriendResponseEvent
import com.hokm.platform.domain.GameChatMessage
import com.hokm.platform.domain.GameState
import com.hokm.platform.domain.MatchResult
import com.hokm.platform.domain.NewFriendEvent
import com.hokm.platform.domain.QueueStatus
import com.hokm.platform.domain.QueueType
import com.hokm.platform.domain.RankChange
import com.hokm.platform.domain.RankTier
import com.hokm.platform.domain.RoomInvite
import com.hokm.platform.domain.RoomStateUpdate
import com.hokm.platform.domain.SeatInfo
import com.hokm.platform.domain.VoiceIceServer
import com.hokm.platform.domain.VoiceParticipant
import com.hokm.platform.domain.VoiceSignalEvent
import com.hokm.platform.domain.VoiceSignalPayload
import com.hokm.platform.domain.VoiceWindowOpenEvent
import com.hokm.platform.domain.VoiceWindowReason
import com.hokm.platform.domain.toGameState
import com.hokm.platform.domain.toTutorialGameState
import com.hokm.platform.util.TokenManager
import io.socket.client.Ack
import io.socket.client.IO
import io.socket.client.Socket
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

data class TrickResultEvent(val winningSeat: Int)

/**
 * خروجی رویداد game:started - همراه با پخش تکیِ سرور برای تعیین حاکم.
 * revealSequence ترتیب دقیق seat-به-seatِ کارت‌هایی هست که سرور رو کرده تا
 * به اولین آس برسه (نگاه کن به dealer.js::dealToFindHakem سمت بک‌اند)؛ از
 * دور دوم به بعد (حاکمِ تیمِ برنده‌ی دور قبل) این لیست خالیه چون پخشی انجام
 * نشده و UI باید مستقیم hakemSeat رو نشون بده، بدون انیمیشن.
 */
data class HakemRevealEvent(
    val hakemSeat: Int,
    val revealSequence: List<com.hokm.platform.domain.TrickCard>,
)

/**
 * خروجی tutorial:card_played (فاز ۱۵). trickJustCompleted فقط وقتی
 * trickComplete=true پره؛ teachKey بیشتر برای دیباگ/لاگ داخلیه و لازم نیست
 * توی UI نمایش داده بشه (پیام واقعی همیشه از tutorial.message میاد).
 */
data class TutorialCardPlayedEvent(
    val seat: Int,
    val card: com.hokm.platform.domain.Card,
    val trickComplete: Boolean,
    val trickWinningSeat: Int? = null,
)

/**
 * یک پیام خام DIRECT یا CLAN که تازه از سوکت رسیده (chat:direct_message /
 * chat:clan_message). عمداً domain.ChatMessage نیست: بک‌اند نام فرستنده رو
 * همراه پیام نمی‌فرسته (فقط senderId)، پس resolve کردن senderDisplayName باید
 * سمت ViewModel (که به لیست دوستان/اعضای کلن دسترسی داره) انجام بشه، نه اینجا.
 */
data class IncomingChatMessage(
    val id: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
)

/**
 * کلیدهای یک JSONObject رو به‌صورت List<String> صریح برمی‌گردونه.
 * JSONObject.keys() نوع Iterator<String> برمی‌گردونه ولی به‌خاطر signature قدیمی
 * java.util.Iterator (raw type)، کامپایلر Kotlin گاهی نمی‌تونه نوع عنصرها رو موقع
 * زنجیره‌کردن asSequence().mapNotNull { it.toIntOrNull() } درست inference کنه و
 * خطای "Cannot infer type for this parameter" / "Unresolved reference 'toIntOrNull'"
 * می‌ده. با یک تابع کمکی که خروجیش صریحاً List<String> است، این ابهام از بین می‌ره.
 */
private fun jsonObjectKeys(json: JSONObject): List<String> {
    val result = mutableListOf<String>()
    val iterator = json.keys()
    while (iterator.hasNext()) {
        result.add(iterator.next() as String)
    }
    return result
}

/** خروجی رویداد game:round_over - یک دور (ست) تموم شد. tricksWon مال همون دوریه که الان تموم شد. */
data class RoundOverEvent(
    val winningTeam: Int,
    val tricksWon: List<Int> = emptyList(),
)

/** پاسخ callback ای voice:join - iceServers برای ساخت RTCPeerConnection، و اعضای فعلی کانال (بدون خودمون). */
data class VoiceJoinResult(
    val iceServers: List<VoiceIceServer>,
    val existingParticipants: List<VoiceParticipant>,
)

class SocketManager(private val tokenManager: TokenManager) {
    private var socket: Socket? = null
    private val emitterScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Main.immediate)

    // Connection state
    private val _isConnected = MutableStateFlow(false)
    val isConnected: StateFlow<Boolean> = _isConnected.asStateFlow()

    // Room state
    private val _roomState = MutableStateFlow<RoomStateUpdate?>(null)
    val roomState: StateFlow<RoomStateUpdate?> = _roomState.asStateFlow()

    // Game state
    private val _gameState = MutableStateFlow<GameState?>(null)
    val gameState: StateFlow<GameState?> = _gameState.asStateFlow()

    // فاز ۱۵ - آموزش داخل‌برنامه‌ای. یک session جدا و in-memory (نه room واقعی)،
    // پس یک StateFlow کاملاً مستقل از gameState بالا - با disconnect/room واقعی
    // هیچ تداخلی نداره.
    private val _tutorialState = MutableStateFlow<com.hokm.platform.domain.TutorialGameState?>(null)
    val tutorialState: StateFlow<com.hokm.platform.domain.TutorialGameState?> = _tutorialState.asStateFlow()

    // کارت زده‌شده در آموزش (چه کاربر چه ربات) - برای انیمیشن + تشخیص پایان دست،
    // معادل GAME_CARD_PLAYED/GAME_TRICK_RESULT بازی واقعی ولی در یک رویداد واحد
    // (طبق قرارداد tutorial:card_played که trickComplete/trickJustCompleted رو هم داره).
    private val _tutorialCardPlayed = MutableSharedFlow<TutorialCardPlayedEvent>()
    val tutorialCardPlayed: SharedFlow<TutorialCardPlayedEvent> = _tutorialCardPlayed.asSharedFlow()

    // Game started event (رویداد یک‌بارمصرف - برای انیمیشن/ناوبری لحظه‌ای)
    private val _gameStarted = MutableSharedFlow<Boolean>()
    val gameStarted: SharedFlow<Boolean> = _gameStarted.asSharedFlow()

    // جزئیات کامل game:started (hakemSeat + revealSequence) - برای پخش انیمیشنِ
    // تعیین حاکم. جدا از _gameStarted بالا نگه داشته شده چون اون فقط یک سیگنال
    // boolean ساده‌ست (برای ناوبری RoomViewModel) و تغییرش می‌تونست مصرف‌کننده‌های
    // فعلیش رو بشکنه.
    private val _hakemReveal = MutableSharedFlow<HakemRevealEvent>()
    val hakemReveal: SharedFlow<HakemRevealEvent> = _hakemReveal.asSharedFlow()

    // همون سیگنال، ولی به‌صورت StateFlow با replay - چون SharedFlow بالا
    // subscriber ندید رویداد رو گم می‌کنه. برای matchmaking این ریسک واقعیه:
    // سرور بلافاصله بعد از room:state رویداد game:started رو هم می‌فرسته
    // (نگاه کن به notifyMatchFormed سمت سرور)، و ممکنه این پیام برسه *قبل*
    // از این‌که RoomViewModel جدید (که بعد از ناوبری ساخته می‌شه) فرصت
    // subscribe کردن به گیر بیاره. با collect کردن این StateFlow به‌جای
    // SharedFlow بالا، RoomViewModel حتی اگه دیر برسه هم مقدار true رو می‌بینه.
    // بعد از leaveRoom()/disconnect() یا شروع یک room جدید به false ریست می‌شه.
    private val _gameStartedForCurrentRoom = MutableStateFlow(false)
    val gameStartedForCurrentRoom: StateFlow<Boolean> = _gameStartedForCurrentRoom.asStateFlow()

    // صف matchmaking - وقتی غیر null باشه یعنی همین الان تو صف این نوعیم.
    // به‌محض match_found/leave_queue/disconnect دوباره null می‌شه.
    private val _matchmakingQueue = MutableStateFlow<QueueType?>(null)
    val matchmakingQueue: StateFlow<QueueType?> = _matchmakingQueue.asStateFlow()

    // یک match پیدا شد (روم واقعی و seat از طریق roomState/gameStarted که
    // بلافاصله بعد از این هم می‌رسن پر می‌شن - این فقط سیگنال «صف تموم شد»ه).
    private val _matchmakingMatchFound = MutableSharedFlow<QueueType>()
    val matchmakingMatchFound: SharedFlow<QueueType> = _matchmakingMatchFound.asSharedFlow()

    // Trick resolved (winner determined) - emitted right before the next game:state arrives,
    // so the UI can play a "collect the trick" animation toward the winner's seat first
    private val _trickResult = MutableSharedFlow<TrickResultEvent>()
    val trickResult: SharedFlow<TrickResultEvent> = _trickResult.asSharedFlow()

    // Round over (one team reached 7 tricks in the current round) - fired once per round,
    // separate from matchOver (which fires only when a team reaches 7 SETS and the whole match ends).
    private val _roundOver = MutableSharedFlow<RoundOverEvent>()
    val roundOver: SharedFlow<RoundOverEvent> = _roundOver.asSharedFlow()

    // Match over (a team reached 7 sets - the whole game is finished)
    private val _matchOver = MutableSharedFlow<MatchResult>()
    val matchOver: SharedFlow<MatchResult> = _matchOver.asSharedFlow()

    // Error events
    private val _errors = MutableSharedFlow<String>()
    val errors: SharedFlow<String> = _errors.asSharedFlow()

    // =========================================================================
    // فاز ۱۱ - اجتماعی و کلن: state/رویدادهای real-time
    // =========================================================================

    // یک درخواست دوستی جدید دریافت شد (رویداد friend:request_received)
    private val _friendRequestReceived = MutableSharedFlow<FriendRequestReceivedEvent>()
    val friendRequestReceived: SharedFlow<FriendRequestReceivedEvent> = _friendRequestReceived.asSharedFlow()

    // یکی از درخواست‌های دوستی ارسالی ما قبول/رد شد
    private val _friendResponseEvent = MutableSharedFlow<FriendResponseEvent>()
    val friendResponseEvent: SharedFlow<FriendResponseEvent> = _friendResponseEvent.asSharedFlow()

    // دوست جدید (درخواست معکوس خودکار قبول شد - نگاه کن به friend.service.js)
    private val _newFriendEvent = MutableSharedFlow<NewFriendEvent>()
    val newFriendEvent: SharedFlow<NewFriendEvent> = _newFriendEvent.asSharedFlow()

    // یک دوست ما رو مستقیم به یک room دعوت کرد (room:invite_received)
    private val _roomInviteReceived = MutableSharedFlow<RoomInvite>()
    val roomInviteReceived: SharedFlow<RoomInvite> = _roomInviteReceived.asSharedFlow()

    // پیام چت خصوصی جدید (چه از طرف مقابل، چه echo خودمون از سرور)
    private val _directMessageReceived = MutableSharedFlow<IncomingChatMessage>()
    val directMessageReceived: SharedFlow<IncomingChatMessage> = _directMessageReceived.asSharedFlow()

    // پیام چت کلن جدید (به همه‌ی اعضای آنلاین کلن پخش می‌شه، شامل خودِ فرستنده)
    private val _clanMessageReceived = MutableSharedFlow<IncomingChatMessage>()
    val clanMessageReceived: SharedFlow<IncomingChatMessage> = _clanMessageReceived.asSharedFlow()

    // پیام چت داخل بازی - این یکی برخلاف دو تای بالا از قبل کاملاً resolve شده
    // (displayName همراه خودشه)، پس مستقیم به‌عنوان domain.GameChatMessage امیت می‌شه.
    private val _gameChatMessage = MutableSharedFlow<GameChatMessage>()
    val gameChatMessage: SharedFlow<GameChatMessage> = _gameChatMessage.asSharedFlow()

    // =========================================================================
    // فاز ۱۲ - ویس‌چت: state/رویدادهای real-time
    // =========================================================================

    // پنجره‌ی ویس این room همین الان باز شده (LOBBY/BETWEEN_ROUNDS/MATCH_OVER).
    // null یعنی هیچ پنجره‌ای باز نیست (یا هنوز خبری نرسیده، یا voice:window_closed اومده).
    private val _voiceWindow = MutableStateFlow<VoiceWindowOpenEvent?>(null)
    val voiceWindow: StateFlow<VoiceWindowOpenEvent?> = _voiceWindow.asStateFlow()

    // لیست فعلی شرکت‌کنندگان کانال ویس این room (به‌روزشده با هر join/leave/mute).
    private val _voiceParticipants = MutableStateFlow<List<VoiceParticipant>>(emptyList())
    val voiceParticipants: StateFlow<List<VoiceParticipant>> = _voiceParticipants.asStateFlow()

    // یک peer جدید وارد کانال ویس شد - کلاینت باید RTCPeerConnection بسازه و منتظر offer بمونه.
    private val _voicePeerJoined = MutableSharedFlow<VoiceParticipant>()
    val voicePeerJoined: SharedFlow<VoiceParticipant> = _voicePeerJoined.asSharedFlow()

    // یک peer از کانال ویس خارج شد - کلاینت باید RTCPeerConnection مربوطه رو ببنده.
    private val _voicePeerLeft = MutableSharedFlow<String>() // userId
    val voicePeerLeft: SharedFlow<String> = _voicePeerLeft.asSharedFlow()

    // پیام سیگنالینگ WebRTC (SDP offer/answer یا ICE candidate) از یک peer دیگه.
    private val _voiceSignalReceived = MutableSharedFlow<VoiceSignalEvent>()
    val voiceSignalReceived: SharedFlow<VoiceSignalEvent> = _voiceSignalReceived.asSharedFlow()

    // نشانگر «در حال صحبت» یک peer دیگه تغییر کرد (userId, speaking).
    private val _voicePeerSpeaking = MutableSharedFlow<Pair<String, Boolean>>()
    val voicePeerSpeaking: SharedFlow<Pair<String, Boolean>> = _voicePeerSpeaking.asSharedFlow()

    // Current room ID for reconnect
    private var currentRoomId: String? = null
    private var currentSeat: Int = -1

    fun connect() {
        if (socket?.connected() == true) return

        val token = tokenManager.accessToken ?: run {
            Log.e(TAG, "No access token available")
            return
        }

        val options = IO.Options.builder()
            .setAuth(mapOf("token" to token))
            .setReconnection(true)
            .setReconnectionAttempts(10)
            .setReconnectionDelay(1000)
            .setReconnectionDelayMax(5000)
            .build()

        socket = IO.socket(URI.create(BuildConfig.SOCKET_URL), options)
        setupListeners()
        socket?.connect()
    }

    fun disconnect() {
        socket?.disconnect()
        socket?.off()
        socket = null
        _isConnected.value = false
        _roomState.value = null
        _gameState.value = null
        _tutorialState.value = null
        _matchmakingQueue.value = null
        _gameStartedForCurrentRoom.value = false
        _voiceWindow.value = null
        _voiceParticipants.value = emptyList()
        currentRoomId = null
        currentSeat = -1
    }

    // =========================================================================
    // Client → Server emissions
    // =========================================================================

    suspend fun createRoom(mode: String = "CASUAL", botDifficulty: String? = null): String {
        ensureConnected()
        val data = JSONObject().put("mode", mode)
        botDifficulty?.let { data.put("botDifficulty", it) }
        return suspendEmitWithAck(SocketEvents.ROOM_CREATE, data)
    }

    suspend fun joinRoom(roomId: String? = null, inviteCode: String? = null): String {
        ensureConnected()
        val data = JSONObject()
        roomId?.let { data.put("roomId", it) }
        inviteCode?.let { data.put("inviteCode", it) }
        return suspendEmitWithAck(SocketEvents.ROOM_JOIN, data)
    }

    fun leaveRoom() {
        socket?.emit(SocketEvents.ROOM_LEAVE)
        _roomState.value = null
        _gameState.value = null
        _gameStartedForCurrentRoom.value = false
        _voiceWindow.value = null
        _voiceParticipants.value = emptyList()
        currentRoomId = null
        currentSeat = -1
    }

    fun startGame() {
        socket?.emit(SocketEvents.GAME_START)
    }

    fun chooseHokm(suit: String) {
        socket?.emit(SocketEvents.GAME_CHOOSE_HOKM, JSONObject().put("suit", suit))
    }

    fun playCard(cardId: String) {
        socket?.emit(SocketEvents.GAME_PLAY_CARD, JSONObject().put("cardId", cardId))
    }

    fun reconnect(roomId: String) {
        socket?.emit(SocketEvents.ROOM_RECONNECT, JSONObject().put("roomId", roomId))
    }

    /**
     * میزبان یک صندلی خالی رو با ربات پر می‌کنه (فقط قبل از شروع بازی).
     * @param seat شماره‌ی صندلی (۰ تا ۳)
     * @param difficulty سطح ربات؛ اگه null باشه، بک‌اند از پیش‌فرض MEDIUM استفاده می‌کنه.
     */
    suspend fun addBotToSeat(seat: Int, difficulty: String? = null): String {
        ensureConnected()
        val data = JSONObject().put("seat", seat)
        difficulty?.let { data.put("difficulty", it) }
        return suspendEmitWithAck(SocketEvents.ROOM_ADD_BOT, data)
    }

    /**
     * وارد صف matchmaking (RANKED یا CASUAL) می‌شه. اگه از قبل تو یک room
     * دیگه باشه سرور خطای ALREADY_IN_ROOM می‌ده (از طریق errors SharedFlow).
     * @return true اگه واقعاً تازه وارد صف شده، false اگه از قبل تو همین صف بوده (idempotent سمت سرور).
     */
    suspend fun joinMatchmakingQueue(queueType: QueueType): Boolean {
        ensureConnected()
        val data = JSONObject().put("queueType", queueType.raw)
        return kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            socket?.emit(SocketEvents.MATCHMAKING_JOIN_QUEUE, data, Ack { args ->
                val response = args.firstOrNull() as? JSONObject
                val error = response?.optNullableString("error")
                if (error != null) {
                    continuation.resumeWith(Result.failure(Exception(error)))
                } else {
                    _matchmakingQueue.value = queueType
                    val alreadyQueued = response?.optBoolean("alreadyQueued", false) ?: false
                    continuation.resumeWith(Result.success(!alreadyQueued))
                }
            }) ?: continuation.resumeWith(Result.failure(Exception("Socket not initialized")))
        }
    }

    /**
     * انصراف از صف matchmaking - کاربر دکمه‌ی «لغو جست‌وجو» رو زده.
     */
    fun leaveMatchmakingQueue(queueType: QueueType) {
        socket?.emit(SocketEvents.MATCHMAKING_LEAVE_QUEUE, JSONObject().put("queueType", queueType.raw))
        if (_matchmakingQueue.value == queueType) {
            _matchmakingQueue.value = null
        }
    }

    /**
     * وضعیت لحظه‌ای صف (مدت انتظار، موقعیت تقریبی) - برای نمایش تایمر/اسپینر.
     * اگه بازیکن الان تو صف نباشه null برمی‌گردونه.
     */
    suspend fun fetchQueueStatus(queueType: QueueType): QueueStatus? {
        val data = JSONObject().put("queueType", queueType.raw)
        return kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            socket?.emit(SocketEvents.MATCHMAKING_STATUS, data, Ack { args ->
                val response = args.firstOrNull() as? JSONObject
                val statusObj = response?.optJSONObject("status")
                if (statusObj == null) {
                    continuation.resumeWith(Result.success(null))
                } else {
                    continuation.resumeWith(
                        Result.success(
                            QueueStatus(
                                queueType = queueType,
                                waitSeconds = statusObj.optInt("waitSeconds", 0),
                                position = if (statusObj.isNull("position")) null else statusObj.optInt("position"),
                                totalQueued = if (statusObj.isNull("totalQueued")) null else statusObj.optInt("totalQueued"),
                            ),
                        ),
                    )
                }
            }) ?: continuation.resumeWith(Result.success(null))
        }
    }

    // =========================================================================
    // فاز ۱۱ - اجتماعی و کلن: Client → Server emissions
    // =========================================================================

    /** درخواست دوستی می‌فرسته. */
    suspend fun sendFriendRequest(receiverId: String) {
        ensureConnected()
        suspendEmitAckOrThrow(SocketEvents.FRIEND_SEND_REQUEST, JSONObject().put("receiverId", receiverId))
    }

    /** به یک درخواست دوستی دریافتی پاسخ می‌ده. */
    suspend fun respondFriendRequest(requestId: String, accept: Boolean) {
        ensureConnected()
        val data = JSONObject().put("requestId", requestId).put("accept", accept)
        suspendEmitAckOrThrow(SocketEvents.FRIEND_RESPOND_REQUEST, data)
    }

    /**
     * یک دوست آنلاین رو مستقیم به یک room دعوت می‌کنه.
     * @return true اگه دوست همین الان آنلاین بود و دعوت واقعاً بهش تحویل داده شد.
     */
    suspend fun inviteFriendToRoom(friendUserId: String, roomId: String): Boolean {
        ensureConnected()
        val data = JSONObject().put("friendUserId", friendUserId).put("roomId", roomId)
        return kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            socket?.emit(SocketEvents.ROOM_INVITE_FRIEND, data, Ack { args ->
                val response = args.firstOrNull() as? JSONObject
                val error = response?.optNullableString("error")
                if (error != null) {
                    continuation.resumeWith(Result.failure(Exception(error)))
                } else {
                    continuation.resumeWith(Result.success(response?.optBoolean("delivered", false) ?: false))
                }
            }) ?: continuation.resumeWith(Result.failure(Exception("Socket not initialized")))
        }
    }

    /** پیام چت خصوصی می‌فرسته (فقط بین دوستان مجازه - بک‌اند enforce می‌کنه). */
    suspend fun sendDirectMessage(receiverId: String, body: String) {
        ensureConnected()
        val data = JSONObject().put("receiverId", receiverId).put("body", body)
        suspendEmitAckOrThrow(SocketEvents.CHAT_DIRECT_SEND, data)
    }

    /** پیام در چت کلن خودمون می‌فرسته (باید عضو یک کلن باشیم). */
    suspend fun sendClanMessage(body: String) {
        ensureConnected()
        suspendEmitAckOrThrow(SocketEvents.CHAT_CLAN_SEND, JSONObject().put("body", body))
    }

    /** پیام چت داخل بازی می‌فرسته (باید همین الان تو یک room نشسته باشیم). */
    suspend fun sendGameChatMessage(body: String) {
        ensureConnected()
        suspendEmitAckOrThrow(SocketEvents.CHAT_GAME_SEND, JSONObject().put("body", body))
    }

    // =========================================================================
    // فاز ۱۲ - ویس‌چت: Client → Server emissions
    // =========================================================================

    /**
     * وارد کانال صوتی room فعلی می‌شه. فقط وقتی پنجره‌ی ویس این room باز باشه
     * موفق می‌شه (وگرنه سرور با VOICE_WINDOW_CLOSED رد می‌کنه - نگاه کن به
     * پرتاب Exception با پیام سرور در این حالت).
     */
    suspend fun voiceJoin(): VoiceJoinResult {
        ensureConnected()
        return kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            socket?.emit(SocketEvents.VOICE_JOIN, JSONObject(), Ack { args ->
                val response = args.firstOrNull() as? JSONObject
                val error = response?.optNullableString("error")
                if (error != null) {
                    continuation.resumeWith(Result.failure(Exception(error)))
                    return@Ack
                }

                val iceServers = response?.optJSONArray("iceServers")?.let { array ->
                    (0 until array.length()).mapNotNull { i -> array.optJSONObject(i)?.toVoiceIceServer() }
                } ?: emptyList()

                val participants = response?.optJSONArray("participants")?.let { array ->
                    (0 until array.length()).mapNotNull { i -> array.optJSONObject(i)?.toVoiceParticipant() }
                } ?: emptyList()

                continuation.resumeWith(Result.success(VoiceJoinResult(iceServers, participants)))
            }) ?: continuation.resumeWith(Result.failure(Exception("Socket not initialized")))
        }
    }

    /** خروج آگاهانه از کانال ویس، بدون ترک خودِ room بازی. */
    fun voiceLeave() {
        socket?.emit(SocketEvents.VOICE_LEAVE)
    }

    /**
     * رله‌ی یک پیام سیگنالینگ WebRTC (SDP offer/answer یا ICE candidate) به یک
     * peer مشخص از طریق سرور. سرور محتوای signal رو تفسیر نمی‌کنه، فقط عیناً
     * تحویل می‌ده - پس ساختار JSON اینجا باید دقیقاً با چیزی که VoiceChatManager
     * موقع دریافت (parseVoiceSignal پایین‌تر) انتظار داره یکی باشه.
     */
    fun voiceSignal(targetUserId: String, signal: VoiceSignalPayload) {
        val signalJson = when (signal) {
            is VoiceSignalPayload.Sdp -> JSONObject()
                .put("type", signal.type)
                .put("sdp", signal.sdp)
            is VoiceSignalPayload.IceCandidate -> JSONObject()
                .put("type", "ice-candidate")
                .put("sdpMid", signal.sdpMid)
                .put("sdpMLineIndex", signal.sdpMLineIndex)
                .put("candidate", signal.candidate)
        }
        val data = JSONObject().put("targetUserId", targetUserId).put("signal", signalJson)
        socket?.emit(SocketEvents.VOICE_SIGNAL, data)
    }

    /** قطع/وصل میکروفون خودمون - به بقیه‌ی room broadcast می‌شه (voice:participants). */
    fun voiceMute(muted: Boolean) {
        socket?.emit(SocketEvents.VOICE_MUTE, JSONObject().put("muted", muted))
    }

    /**
     * نشانگر «در حال صحبت‌کردن» خودمون رو اطلاع می‌ده - کلاینت با
     * voice-activity-detection محلی (سطح صدای میکروفون) این رو صدا می‌زنه.
     * توصیه‌شده: throttle حداکثر هر ۳۰۰ میلی‌ثانیه (سرور خودش throttle نمی‌کنه).
     */
    fun voiceSpeaking(speaking: Boolean) {
        socket?.emit(SocketEvents.VOICE_SPEAKING, JSONObject().put("speaking", speaking))
    }

    // =========================================================================
    // فاز ۱۵ - آموزش داخل‌برنامه‌ای: Client → Server emissions
    // =========================================================================
    // برخلاف بقیه‌ی متدهای بالا، این‌ها به هیچ room/Redis وصل نیستن - یک session
    // in-memory تک‌کاربره روی همون socket connection جاریه (نگاه کن به
    // phase15-frontend-guide.md). برای همین نیازی به ack نیست؛ نتیجه‌ی هر اکشن
    // از طریق tutorial:state/tutorial:card_played برمی‌گرده.

    /**
     * شروع (یا ری‌استارت) یک session آموزشی جدید. برخلاف بقیه‌ی متدهای پایین این
     * بخش، این یکی suspend و ensureConnected می‌کنه - چون برخلاف GameScreen (که
     * قبل از رسیدن به این صفحه از طریق createRoom/joinRoom با ack یک اتصال واقعی
     * تضمین‌شده داره)، کاربر ممکنه مستقیم از منو وارد آموزش بشه با یک سوکت کاملاً
     * سرد؛ بدون صبر کردن برای هندشیک واقعی، این اولین emit ممکنه گم بشه.
     */
    suspend fun tutorialStart() {
        ensureConnected()
        socket?.emit(SocketEvents.TUTORIAL_START)
    }

    /** فقط وقتی stepName == HAKEM_INTRO معتبره. */
    fun tutorialNextStep() {
        socket?.emit(SocketEvents.TUTORIAL_NEXT_STEP)
    }

    /** فقط وقتی stepName == CHOOSE_HOKM معتبره - سرور فقط SPADES رو قبول می‌کنه. */
    fun tutorialChooseHokm(suit: String) {
        socket?.emit(SocketEvents.TUTORIAL_CHOOSE_HOKM, JSONObject().put("suit", suit))
    }

    /** فقط وقتی stepName == PLAYING_TRICK و tutorial.isWaitingForUser == true معتبره. */
    fun tutorialPlayCard(cardId: String) {
        socket?.emit(SocketEvents.TUTORIAL_PLAY_CARD, JSONObject().put("cardId", cardId))
    }

    /** خروج از آموزش - session سمت سرور پاک می‌شه؛ بدون پاسخ. */
    fun tutorialExit() {
        socket?.emit(SocketEvents.TUTORIAL_EXIT)
        _tutorialState.value = null
    }

    // =========================================================================
    // Server → Client listeners
    // =========================================================================

    private fun setupListeners() {
        val s = socket ?: return

        s.on(SocketEvents.CONNECT) {
            Log.d(TAG, "Connected: ${s.id()}")
            _isConnected.value = true

            // Auto-reconnect to room if we had one
            currentRoomId?.let { roomId ->
                reconnect(roomId)
            }
        }

        s.on(SocketEvents.DISCONNECT) { args ->
            val reason = args.firstOrNull() as? String ?: "unknown"
            Log.d(TAG, "Disconnected: $reason")
            _isConnected.value = false

            // سرور با disconnect خودکار کاربر رو از کانال ویس هم خارج می‌کنه
            // (نگاه کن به handleVoiceLeave سمت بک‌اند، صدا زده‌شده از هندلر
            // socket.on('disconnect')) و به بقیه‌ی اعضا voice:peer_left
            // می‌فرسته - ولی اون رویدادها طبعاً به خودِ این کلاینتِ قطع‌شده
            // نمی‌رسن. اگه اینجا voiceWindow/voiceParticipants رو پاک نکنیم،
            // بعد از reconnect خودکار socket.io (که فقط room:reconnect می‌زنه،
            // نه voice:join دوباره)، VoiceChatViewModel هم‌چنان isJoined=true
            // فکر می‌کنه در حالی که PeerConnection های محلی‌اش همه یتیم‌ان
            // (طرف مقابل‌ها قبلاً بسته‌ونش) - یعنی کاربر بعد از یک قطعی کوتاه
            // شبکه (خیلی رایج روی موبایل) دکمه‌ی میکروفون رو «متصل» می‌بینه ولی
            // عملاً نه صدایی می‌فرسته نه می‌گیره، بدون هیچ نشونه‌ای. پاک‌کردن
            // این دو Flow اینجا باعث می‌شه voiceWindow.collect در
            // VoiceChatViewModel این تغییر رو به windowOpen=false ببینه و خودش
            // isJoined رو false کنه + voiceChatManager.leaveAll() رو صدا بزنه.
            _voiceWindow.value = null
            _voiceParticipants.value = emptyList()
        }

        s.on(SocketEvents.CONNECT_ERROR) { args ->
            val error = args.firstOrNull() as? Exception
            Log.e(TAG, "Connection error: ${error?.message}")
            _isConnected.value = false
        }

        s.on(SocketEvents.ERROR) { args ->
            val data = args.firstOrNull() as? JSONObject
            val message = data?.optString("message") ?: "خطای ناشناخته"
            val code = data?.optString("code") ?: ""
            Log.w(TAG, "Error: $message ($code)")
            coroutineScopeEmit(_errors, message)
        }

        s.on(SocketEvents.ROOM_STATE) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            parseRoomState(data)
        }

        s.on(SocketEvents.MATCHMAKING_QUEUED) { args ->
            val data = args.firstOrNull() as? JSONObject
            val queueType = QueueType.entries.find { it.raw == data?.optString("queueType") } ?: QueueType.CASUAL
            Log.d(TAG, "Queued for matchmaking: $queueType")
            _matchmakingQueue.value = queueType
        }

        s.on(SocketEvents.MATCHMAKING_LEFT_QUEUE) { args ->
            Log.d(TAG, "Left matchmaking queue")
            _matchmakingQueue.value = null
        }

        s.on(SocketEvents.MATCHMAKING_MATCH_FOUND) { args ->
            val data = args.firstOrNull() as? JSONObject
            val queueType = _matchmakingQueue.value ?: QueueType.CASUAL
            Log.d(TAG, "Matchmaking match found: $queueType")
            _matchmakingQueue.value = null
            // خودِ room:state هم بلافاصله بعد از این رویداد از سرور می‌رسه (نگاه کن
            // به notifyMatchFormed سمت سرور) و توسط لیسنر ROOM_STATE بالا پارس می‌شه.
            coroutineScopeEmit(_matchmakingMatchFound, queueType)
        }

        s.on(SocketEvents.GAME_STARTED) { args ->
            val data = args.firstOrNull() as? JSONObject
            val hakemSeat = data?.optInt("hakemSeat") ?: -1
            Log.d(TAG, "Game started: hakemSeat=$hakemSeat")
            _gameStartedForCurrentRoom.value = true
            coroutineScopeEmit(_gameStarted, true)

            val revealArray = data?.optJSONArray("revealSequence")
            val revealSequence = mutableListOf<com.hokm.platform.domain.TrickCard>()
            if (revealArray != null) {
                for (i in 0 until revealArray.length()) {
                    val entry = revealArray.optJSONObject(i) ?: continue
                    val seat = entry.optInt("seat", -1)
                    val cardObj = entry.optJSONObject("card") ?: continue
                    val card = com.hokm.platform.domain.Card.fromMap(jsonToMap(cardObj))
                    if (seat >= 0) {
                        revealSequence.add(com.hokm.platform.domain.TrickCard(seat = seat, card = card))
                    }
                }
            }
            coroutineScopeEmit(_hakemReveal, HakemRevealEvent(hakemSeat = hakemSeat, revealSequence = revealSequence))
        }

        s.on(SocketEvents.GAME_HOKM_CHOSEN) { args ->
            val data = args.firstOrNull() as? JSONObject
            val hokmSuit = data?.optString("hokmSuit") ?: ""
            Log.d(TAG, "Hokm chosen: $hokmSuit")
        }

        s.on(SocketEvents.GAME_STATE) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            parseGameState(data)
        }

        s.on(SocketEvents.GAME_CARD_PLAYED) { args ->
            val data = args.firstOrNull() as? JSONObject
            val seat = data?.optInt("seat") ?: -1
            val cardObj = data?.optJSONObject("card")
            Log.d(TAG, "Card played by seat $seat")

            // نکته‌ی مهم: وقتی کارت چهارمِ یک دست بازی می‌شه (trickComplete=true)، سرور
            // قبل از فرستادن game:state بعدی، عمداً ~۱ ثانیه صبر می‌کنه (تا game:trick_result
            // هم برسه) - ولی توی همون فاصله، currentTrick سمت موتور بازی از قبل خالی شده
            // (دست جدید شروع شده)، پس اون game:state بعدی دیگه اصلاً کارت چهارم رو نداره.
            // قبلاً این رویداد فقط لاگ می‌شد و هیچ تاثیری روی UI نداشت، در نتیجه کارت
            // آخر هر دست (مخصوصاً وقتی ربات‌ها سریع بازی می‌کردن) اصلاً روی میز دیده نمی‌شد.
            // راه‌حل: همینجا خوش‌بینانه (optimistic) کارت رو به currentTrick محلی اضافه می‌کنیم؛
            // بعداً وقتی game:state واقعی برسه جایگزینش می‌شه (idempotent چون بر اساس seat چک می‌شه).
            if (seat >= 0 && cardObj != null) {
                val current = _gameState.value
                if (current != null && current.currentTrick.none { it.seat == seat }) {
                    val card = com.hokm.platform.domain.Card.fromMap(jsonToMap(cardObj))
                    _gameState.value = current.copy(
                        currentTrick = current.currentTrick + com.hokm.platform.domain.TrickCard(seat = seat, card = card),
                    )
                }
            }
        }

        s.on(SocketEvents.GAME_TRICK_RESULT) { args ->
            val data = args.firstOrNull() as? JSONObject
            val winningSeat = data?.optInt("winningSeat", -1) ?: -1
            Log.d(TAG, "Trick won by seat $winningSeat")
            coroutineScopeEmit(_trickResult, TrickResultEvent(winningSeat))
        }

        s.on(SocketEvents.GAME_ROUND_OVER) { args ->
            val data = args.firstOrNull() as? JSONObject
            val winningTeam = data?.optInt("winningTeam") ?: -1
            Log.d(TAG, "Round over: team $winningTeam wins")
            val tricksWonRaw = data?.optJSONObject("tricksWon")
            val tricksWon = if (tricksWonRaw != null) {
                val maxIndex = jsonObjectKeys(tricksWonRaw).mapNotNull { it.toIntOrNull() }.maxOrNull() ?: -1
                (0..maxIndex).map { team -> tricksWonRaw.optInt(team.toString(), 0) }
            } else emptyList()
            coroutineScopeEmit(_roundOver, RoundOverEvent(winningTeam = winningTeam, tricksWon = tricksWon))
        }

        s.on(SocketEvents.GAME_MATCH_OVER) { args ->
            val data = args.firstOrNull() as? JSONObject
            val winningTeam = data?.optInt("winningTeam") ?: -1
            Log.d(TAG, "Match over: team $winningTeam wins the whole game")
            val setsWonRaw = data?.optJSONObject("setsWon")
            val setsWon = if (setsWonRaw != null) {
                val maxIndex = jsonObjectKeys(setsWonRaw).mapNotNull { it.toIntOrNull() }.maxOrNull() ?: -1
                (0..maxIndex).map { team -> setsWonRaw.optInt(team.toString(), 0) }
            } else emptyList()

            // rankChanges فقط برای بازی‌های RANKED پر می‌شه؛ برای CASUAL/AI و در
            // صورت خطای ثبت رتبه سمت سرور، این فیلد null یا غایب می‌مونه.
            val rankChangesRaw = data?.optJSONArray("rankChanges")
            val rankChanges = if (rankChangesRaw != null) {
                (0 until rankChangesRaw.length()).mapNotNull { i ->
                    val entry = rankChangesRaw.optJSONObject(i) ?: return@mapNotNull null
                    RankChange(
                        userId = entry.optString("userId"),
                        seat = entry.optInt("seat", -1),
                        team = entry.optInt("team", -1),
                        didWin = entry.optBoolean("didWin", false),
                        eloBefore = entry.optInt("eloBefore", 0),
                        eloAfter = entry.optInt("eloAfter", 0),
                        eloChange = entry.optInt("eloChange", 0),
                        tierBefore = RankTier.fromRaw(entry.optString("tierBefore")),
                        tierAfter = RankTier.fromRaw(entry.optString("tierAfter")),
                        gamesPlayed = entry.optInt("gamesPlayed", 0),
                        gamesWon = entry.optInt("gamesWon", 0),
                    )
                }
            } else null

            // coinRewards برای همه‌ی mode ها پر می‌شه (RANKED/CASUAL/PRIVATE/AI)؛
            // ربات‌ها و بازیکنی که باعث رها‌شدن بازی شده توش نیستن (فاز ۱۰).
            val coinRewardsRaw = data?.optJSONArray("coinRewards")
            val coinRewards = if (coinRewardsRaw != null) {
                (0 until coinRewardsRaw.length()).mapNotNull { i ->
                    val entry = coinRewardsRaw.optJSONObject(i) ?: return@mapNotNull null
                    CoinReward(
                        userId = entry.optString("userId"),
                        seat = entry.optInt("seat", -1),
                        coinAwarded = entry.optInt("coinAwarded", 0),
                        coinBalance = entry.optInt("coinBalance", 0),
                    )
                }
            } else emptyList()

            coroutineScopeEmit(
                _matchOver,
                MatchResult(
                    winningTeam = winningTeam,
                    setsWon = setsWon,
                    rankChanges = rankChanges,
                    coinRewards = coinRewards,
                ),
            )
        }

        // سرور وقتی همه‌ی seat های یک روم به ربات تبدیل بشن (مثلاً همه‌ی
        // بازیکن‌های واقعی یکی‌یکی وسط بازی خارج شدن) اون روم رو کامل پاک
        // می‌کنه. در عمل این رویداد تقریباً هیچ‌وقت به یک سوکت انسانی نمی‌رسه
        // (چون تا وقتی یک انسان وصله، seat خودش هیچ‌وقت ربات نمی‌شه)، ولی
        // به‌عنوان یک حالت دفاعی، state محلی رو پاک می‌کنیم تا کلاینت گیر نکنه.
        s.on(SocketEvents.ROOM_CLOSED) { args ->
            Log.d(TAG, "Room closed by server (all players left)")
            _roomState.value = null
            _gameState.value = null
            currentRoomId = null
            currentSeat = -1
        }

        // =====================================================================
        // فاز ۱۱ - اجتماعی و کلن
        // =====================================================================

        s.on(SocketEvents.FRIEND_REQUEST_RECEIVED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(
                _friendRequestReceived,
                FriendRequestReceivedEvent(
                    requestId = data.optString("requestId"),
                    fromUserId = data.optString("fromUserId"),
                    fromUsername = data.optString("fromUsername"),
                ),
            )
        }

        s.on(SocketEvents.FRIEND_REQUEST_ACCEPTED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(
                _friendResponseEvent,
                FriendResponseEvent(
                    accepted = true,
                    byUserId = data.optString("byUserId"),
                    byUsername = data.optNullableString("byUsername"),
                ),
            )
        }

        s.on(SocketEvents.FRIEND_REQUEST_DECLINED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(
                _friendResponseEvent,
                FriendResponseEvent(accepted = false, byUserId = data.optString("byUserId"), byUsername = null),
            )
        }

        s.on(SocketEvents.FRIEND_NEW_FRIEND) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(
                _newFriendEvent,
                NewFriendEvent(
                    friendUserId = data.optString("friendUserId"),
                    friendUsername = data.optNullableString("friendUsername"),
                ),
            )
        }

        s.on(SocketEvents.ROOM_INVITE_RECEIVED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(
                _roomInviteReceived,
                RoomInvite(
                    roomId = data.optString("roomId"),
                    inviteCode = data.optString("inviteCode"),
                    mode = data.optString("mode"),
                    fromUserId = data.optString("fromUserId"),
                    fromDisplayName = data.optNullableString("fromDisplayName"),
                    sentAt = data.optString("sentAt"),
                ),
            )
        }

        s.on(SocketEvents.CHAT_DIRECT_MESSAGE) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(_directMessageReceived, data.toIncomingChatMessage())
        }

        s.on(SocketEvents.CHAT_CLAN_MESSAGE) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(_clanMessageReceived, data.toIncomingChatMessage())
        }

        s.on(SocketEvents.CHAT_GAME_MESSAGE) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            val senderId = data.optString("userId")
            coroutineScopeEmit(
                _gameChatMessage,
                GameChatMessage(
                    seat = data.optInt("seat", -1),
                    userId = senderId,
                    displayName = data.optNullableString("displayName"),
                    body = data.optString("body"),
                    createdAt = data.optString("createdAt"),
                    isMine = senderId.isNotEmpty() && senderId == tokenManager.userId,
                ),
            )
        }

        // =========================================================================
        // فاز ۱۲ - ویس‌چت
        // =========================================================================

        s.on(SocketEvents.VOICE_WINDOW_OPEN) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            _voiceWindow.value = VoiceWindowOpenEvent(
                roomId = data.optString("roomId"),
                reason = VoiceWindowReason.fromRaw(data.optNullableString("reason")),
                durationMs = if (data.isNull("durationMs") || !data.has("durationMs")) {
                    null
                } else {
                    data.optLong("durationMs")
                },
            )
        }

        s.on(SocketEvents.VOICE_WINDOW_CLOSED) { _ ->
            _voiceWindow.value = null
            _voiceParticipants.value = emptyList()
        }

        s.on(SocketEvents.VOICE_PARTICIPANTS) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            val participants = data.optJSONArray("participants")?.let { array ->
                (0 until array.length()).mapNotNull { i -> array.optJSONObject(i)?.toVoiceParticipant() }
            } ?: emptyList()
            _voiceParticipants.value = participants
        }

        s.on(SocketEvents.VOICE_PEER_JOINED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(
                _voicePeerJoined,
                VoiceParticipant(
                    userId = data.optString("userId"),
                    seat = data.optInt("seat", -1),
                    muted = false,
                    speaking = false,
                ),
            )
        }

        s.on(SocketEvents.VOICE_PEER_LEFT) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            coroutineScopeEmit(_voicePeerLeft, data.optString("userId"))
        }

        s.on(SocketEvents.VOICE_SIGNAL_RECEIVED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            val fromUserId = data.optString("fromUserId")
            val signalJson = data.optJSONObject("signal") ?: return@on
            val payload = signalJson.toVoiceSignalPayload() ?: return@on
            coroutineScopeEmit(_voiceSignalReceived, VoiceSignalEvent(fromUserId, payload))
        }

        s.on(SocketEvents.VOICE_SPEAKING_RECEIVED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            val userId = data.optString("userId")
            val speaking = data.optBoolean("speaking", false)
            coroutineScopeEmit(_voicePeerSpeaking, userId to speaking)
        }

        // =========================================================================
        // فاز ۱۵ - آموزش داخل‌برنامه‌ای
        // =========================================================================

        s.on(SocketEvents.TUTORIAL_STATE) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            parseTutorialState(data)
        }

        s.on(SocketEvents.TUTORIAL_CARD_PLAYED) { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@on
            val seat = data.optInt("seat", -1)
            val cardObj = data.optJSONObject("card") ?: return@on
            val card = com.hokm.platform.domain.Card.fromMap(jsonToMap(cardObj))
            val trickComplete = data.optBoolean("trickComplete", false)
            val trickWinningSeat = data.optJSONObject("trickJustCompleted")
                ?.let { if (it.isNull("winningSeat")) null else it.optInt("winningSeat") }

            // خوش‌بینانه (optimistic) کارت رو به currentTrick محلی اضافه می‌کنیم - دقیقاً
            // همون منطقی که GAME_CARD_PLAYED بالاتر برای بازی واقعی انجام می‌ده، چون سرور
            // بین کارت‌های ربات ~۷۰۰ میلی‌ثانیه صبر می‌کنه و tutorial:state بعدی ممکنه دیر برسه.
            if (seat >= 0) {
                val current = _tutorialState.value
                if (current != null && current.base.currentTrick.none { it.seat == seat }) {
                    val updatedBase = current.base.copy(
                        currentTrick = current.base.currentTrick + com.hokm.platform.domain.TrickCard(seat = seat, card = card),
                    )
                    _tutorialState.value = current.copy(base = updatedBase)
                }
            }

            coroutineScopeEmit(
                _tutorialCardPlayed,
                TutorialCardPlayedEvent(
                    seat = seat,
                    card = card,
                    trickComplete = trickComplete,
                    trickWinningSeat = trickWinningSeat,
                ),
            )
        }
    }

    /** یک {urls, username?, credential?} رو به VoiceIceServer پارس می‌کنه. */
    private fun JSONObject.toVoiceIceServer(): VoiceIceServer {
        val urls = optJSONArray("urls")?.let { array ->
            (0 until array.length()).mapNotNull { i -> array.optString(i) }
        } ?: emptyList()
        return VoiceIceServer(
            urls = urls,
            username = optNullableString("username"),
            credential = optNullableString("credential"),
        )
    }

    /** یک {userId, seat, muted, speaking} رو به VoiceParticipant پارس می‌کنه. */
    private fun JSONObject.toVoiceParticipant() = VoiceParticipant(
        userId = optString("userId"),
        seat = optInt("seat", -1),
        muted = optBoolean("muted", false),
        speaking = optBoolean("speaking", false),
    )

    /**
     * محتوای یک پیام سیگنالینگ رو بر اساس فیلد "type" پارس می‌کنه:
     * "offer"/"answer" یعنی SDP، "ice-candidate" یعنی ICE candidate. سرور خودش
     * این ساختار رو تفسیر نمی‌کنه (فقط relay می‌کنه)، پس این تابع باید دقیقاً
     * با ساختاری که voiceSignal() بالاتر می‌فرسته (و کتابخانه‌ی WebRTC اندروید
     * تولید می‌کنه) هماهنگ بمونه.
     */
    private fun JSONObject.toVoiceSignalPayload(): VoiceSignalPayload? {
        return when (optString("type")) {
            "offer", "answer" -> {
                val sdp = optNullableString("sdp") ?: return null
                VoiceSignalPayload.Sdp(type = optString("type"), sdp = sdp)
            }
            "ice-candidate" -> VoiceSignalPayload.IceCandidate(
                sdpMid = optNullableString("sdpMid"),
                sdpMLineIndex = optInt("sdpMLineIndex", 0),
                candidate = optString("candidate"),
            )
            else -> null
        }
    }

    /** پیام خام DIRECT/CLAN رو (id, senderId, body, createdAt) از JSON پارس می‌کنه. */
    private fun JSONObject.toIncomingChatMessage() = IncomingChatMessage(
        id = optString("id"),
        senderId = optString("senderId"),
        body = optString("body"),
        createdAt = optString("createdAt"),
    )

    // =========================================================================
    // State parsing
    // =========================================================================

    private fun parseRoomState(data: JSONObject) {
        try {
            val room = data.optJSONObject("room") ?: return
            val yourSeat = data.optInt("yourSeat", -1)
            val newRoomId = room.optString("id")

            // اگه این room:state مربوط به یک room کاملاً متفاوته (نه reconnect/آپدیت
            // همون روم قبلی - مثلاً بعد از matchmaking یک match قبلی، صف رفتیم و
            // یک match جدید پیدا شده)، پرچم gameStarted قبلی دیگه معتبر نیست.
            if (currentRoomId != null && currentRoomId != newRoomId) {
                _gameStartedForCurrentRoom.value = false
            }

            currentRoomId = newRoomId
            currentSeat = yourSeat

            val inviteCode = room.optString("inviteCode", "")
            val seatsArray = room.optJSONArray("seats") ?: JSONArray()

            val seats = mutableListOf<SeatInfo>()
            for (i in 0 until seatsArray.length()) {
                val seatObj = seatsArray.optJSONObject(i) ?: continue
                seats.add(
                    SeatInfo(
                        seat = seatObj.optInt("seat", i),
                        userId = seatObj.optNullableString("userId"),
                        username = seatObj.optNullableString("displayName")
                            ?: seatObj.optNullableString("username"),
                        isBot = seatObj.optBoolean("isBot", false),
                        botDifficulty = seatObj.optNullableString("botDifficulty"),
                    )
                )
            }

            _roomState.value = RoomStateUpdate(
                roomId = currentRoomId ?: "",
                inviteCode = inviteCode,
                yourSeat = yourSeat,
                seats = seats,
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse room state: ${e.message}")
        }
    }

    private fun parseGameState(data: JSONObject) {
        try {
            val stateMap = jsonToMap(data)
            val usernames = _roomState.value?.seats?.associate { it.seat to it.username } ?: emptyMap()
            val botSeats = _roomState.value?.seats?.filter { it.isBot }?.map { it.seat }?.toSet() ?: emptySet()
            val state = stateMap.toGameState(yourSeat = currentSeat, usernames = usernames, botSeats = botSeats)
            _gameState.value = state
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse game state: ${e.message}")
        }
    }

    // آموزش همیشه از دید seat 0 (کاربر) میاد و room/username واقعی نداره -
    // toTutorialGameState خودش این رو با yourSeat=0 هندل می‌کنه.
    private fun parseTutorialState(data: JSONObject) {
        try {
            val stateMap = jsonToMap(data)
            _tutorialState.value = stateMap.toTutorialGameState()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse tutorial state: ${e.message}")
        }
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    /**
     * مطمئن می‌شه سوکت وصله؛ اگه وصل نبود، خودش connect() رو صدا می‌زنه و
     * تا برقراری واقعی اتصال (یا timeout) صبر می‌کنه. این جلوی کرش‌هایی رو می‌گیره
     * که وقتی createRoom/joinRoom قبل از اتصال دستی صدا زده بشن اتفاق می‌افتادن.
     */
    private suspend fun ensureConnected() {
        if (socket?.connected() == true) return

        connect()

        val connected = kotlinx.coroutines.withTimeoutOrNull(10_000) {
            isConnected.first { it }
        }
        if (connected != true) {
            throw Exception("اتصال به سرور برقرار نشد")
        }
    }

    /**
     * مقدار رشته‌ای رو از JSONObject می‌خونه و null واقعی برمی‌گردونه
     * (نه رشته‌ی "null") وقتی کلید غایبه یا مقدارش JSON null هست.
     * JSONObject.optString(key, null) عملاً کامپایل نمی‌شه چون امضاش @NonNull fallback می‌خواد،
     * و optString(key) به‌تنهایی برای JSON null مقدار "null" (رشته) برمی‌گردونه نه Kotlin null.
     */
    private fun JSONObject.optNullableString(key: String): String? {
        return if (isNull(key)) null else if (has(key)) getString(key) else null
    }

    private suspend fun suspendEmitWithAck(event: String, data: JSONObject): String {
        return kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            socket?.emit(event, data, Ack { args ->
                val response = args.firstOrNull()
                when {
                    response is JSONObject -> {
                        val error = response.optNullableString("error")
                        if (error != null) {
                            continuation.resumeWith(Result.failure(Exception(error)))
                        } else {
                            // بک‌اند برای room:create / room:join مقدار { roomId } رو ack می‌کنه.
                            // قبلاً اینجا کل response.toString() برگردونده می‌شد (کل JSON به‌عنوان روم‌آیدی!)
                            // که باعث می‌شد onSuccess با یک رشته‌ی نامعتبر صدا زده بشه.
                            val roomId = response.optNullableString("roomId") ?: response.toString()
                            continuation.resumeWith(Result.success(roomId))
                        }
                    }
                    response is String -> {
                        continuation.resumeWith(Result.success(response))
                    }
                    else -> {
                        continuation.resumeWith(Result.success(""))
                    }
                }
            }) ?: continuation.resumeWith(Result.failure(Exception("Socket not initialized")))
        }
    }

    /**
     * برای رویدادهایی که ack ساده‌ی {error?} برمی‌گردونن (بدون یک payload
     * موفقیت خاص که کالر بهش نیاز داشته باشه؛ داده‌ی واقعی از طریق broadcast
     * جدا - مثلاً chat:direct_message - می‌رسه، نه از خودِ ack). موفقیت = Unit،
     * وجود کلید error در پاسخ = پرتاب Exception.
     */
    private suspend fun suspendEmitAckOrThrow(event: String, data: JSONObject) {
        kotlinx.coroutines.suspendCancellableCoroutine<Unit> { continuation ->
            socket?.emit(event, data, Ack { args ->
                val response = args.firstOrNull() as? JSONObject
                val error = response?.optNullableString("error")
                if (error != null) {
                    continuation.resumeWith(Result.failure(Exception(error)))
                } else {
                    continuation.resumeWith(Result.success(Unit))
                }
            }) ?: continuation.resumeWith(Result.failure(Exception("Socket not initialized")))
        }
    }

    private fun jsonToMap(json: JSONObject): Map<String, Any?> {
        val map = mutableMapOf<String, Any?>()
        val keys = json.keys()
        while (keys.hasNext()) {
            val key = keys.next() as String
            val value = json.get(key)
            map[key] = when (value) {
                is JSONObject -> jsonToMap(value)
                is JSONArray -> jsonToList(value)
                JSONObject.NULL -> null
                else -> value
            }
        }
        return map
    }

    private fun <T> coroutineScopeEmit(flow: MutableSharedFlow<T>, value: T) {
        emitterScope.launch { flow.emit(value) }
    }

    private fun jsonToList(array: JSONArray): List<Any?> {
        return (0 until array.length()).map { i ->
            val value = array.get(i)
            when (value) {
                is JSONObject -> jsonToMap(value)
                is JSONArray -> jsonToList(value)
                JSONObject.NULL -> null
                else -> value
            }
        }
    }

    companion object {
        private const val TAG = "SocketManager"
    }
}