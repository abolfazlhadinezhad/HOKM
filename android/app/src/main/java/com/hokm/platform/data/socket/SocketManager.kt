package com.hokm.platform.data.socket

import android.util.Log
import com.hokm.platform.BuildConfig
import com.hokm.platform.domain.GameState
import com.hokm.platform.domain.RoomStateUpdate
import com.hokm.platform.domain.SeatInfo
import com.hokm.platform.domain.toGameState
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

    // Game started event
    private val _gameStarted = MutableSharedFlow<Boolean>()
    val gameStarted: SharedFlow<Boolean> = _gameStarted.asSharedFlow()

    // Trick resolved (winner determined) - emitted right before the next game:state arrives,
    // so the UI can play a "collect the trick" animation toward the winner's seat first
    private val _trickResult = MutableSharedFlow<TrickResultEvent>()
    val trickResult: SharedFlow<TrickResultEvent> = _trickResult.asSharedFlow()

    // Error events
    private val _errors = MutableSharedFlow<String>()
    val errors: SharedFlow<String> = _errors.asSharedFlow()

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

        s.on(SocketEvents.GAME_STARTED) { args ->
            val data = args.firstOrNull() as? JSONObject
            Log.d(TAG, "Game started: hakemSeat=${data?.optInt("hakemSeat")}")
            coroutineScopeEmit(_gameStarted, true)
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
            Log.d(TAG, "Card played by seat $seat")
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
    }

    // =========================================================================
    // State parsing
    // =========================================================================

    private fun parseRoomState(data: JSONObject) {
        try {
            val room = data.optJSONObject("room") ?: return
            val yourSeat = data.optInt("yourSeat", -1)

            currentRoomId = room.optString("id")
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