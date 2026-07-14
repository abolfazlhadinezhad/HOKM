package com.hokm.platform.ui.chat

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.ChatMessage
import com.hokm.platform.domain.DirectConversationSummary
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * ViewModel لیست مکالمات خصوصی اخیر (صفحه‌ی "پیام‌ها"). با اومدن یک پیام
 * مستقیم جدید real-time (از هر کسی)، لیست خودکار تازه می‌شه تا آخرین پیام و
 * ترتیب مکالمات درست بمونه.
 */
class DirectMessagesViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val chatRepository = app.container.chatRepository
    private val socketManager = app.container.socketManager

    var conversations by mutableStateOf<List<DirectConversationSummary>>(emptyList())
        private set

    var isLoading by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    init {
        viewModelScope.launch {
            socketManager.directMessageReceived.collect {
                loadConversations()
            }
        }
    }

    fun loadInitial() {
        socketManager.connect() // برای دریافت پیام‌های real-time در حین بودن تو این صفحه
        loadConversations()
    }

    fun loadConversations() {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                conversations = chatRepository.listRecentConversations()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت لیست پیام‌ها"
            } finally {
                isLoading = false
            }
        }
    }
}

/**
 * ViewModel یک مکالمه‌ی خصوصی مشخص با یک نفر. تاریخچه از REST لود می‌شه؛ پیام‌های
 * جدید real-time (از طریق سوکت) اضافه می‌شن. چون بک‌اند echo ارسال خودمون رو
 * برنمی‌گردونه (فقط گیرنده broadcast می‌گیره)، بعد از ارسال موفق، پیام رو
 * خودمون optimistic به لیست اضافه می‌کنیم.
 */
class DirectChatViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val chatRepository = app.container.chatRepository
    private val socketManager = app.container.socketManager
    private val tokenManager = app.container.tokenManager

    var otherUserId: String = ""
        private set
    var otherDisplayName: String = ""
        private set

    var messages by mutableStateOf<List<ChatMessage>>(emptyList())
        private set

    var isLoading by mutableStateOf(false)
        private set

    var isSending by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    private var listenerStarted = false

    fun start(otherUserId: String, otherDisplayName: String) {
        this.otherUserId = otherUserId
        this.otherDisplayName = otherDisplayName
        socketManager.connect()
        loadHistory()

        if (!listenerStarted) {
            listenerStarted = true
            viewModelScope.launch {
                socketManager.directMessageReceived.collect { incoming ->
                    // فقط پیام‌هایی که مربوط به همین مکالمه‌ن (از طرف مقابل همین چت اومدن)
                    if (incoming.senderId == this@DirectChatViewModel.otherUserId) {
                        val newMessage = ChatMessage(
                            id = incoming.id,
                            senderId = incoming.senderId,
                            body = incoming.body,
                            createdAt = incoming.createdAt,
                            isMine = false,
                            senderDisplayName = this@DirectChatViewModel.otherDisplayName,
                        )
                        if (messages.none { it.id == newMessage.id }) {
                            messages = messages + newMessage
                        }
                    }
                }
            }
        }
    }

    private fun loadHistory() {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                messages = chatRepository.getDirectHistory(
                    otherUserId = otherUserId,
                    myUserId = tokenManager.userId ?: "",
                    myDisplayName = tokenManager.username,
                    otherDisplayName = otherDisplayName,
                )
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت تاریخچه‌ی چت"
            } finally {
                isLoading = false
            }
        }
    }

    fun sendMessage(body: String) {
        val trimmed = body.trim()
        if (trimmed.isBlank() || isSending) return

        viewModelScope.launch {
            isSending = true
            errorMessage = null
            try {
                socketManager.sendDirectMessage(otherUserId, trimmed)
                // echo محلی - سرور echo رو برای فرستنده broadcast نمی‌کنه، پس خودمون
                // خوش‌بینانه پیام رو اضافه می‌کنیم. id موقتیه، فقط برای key کامپوز لازمه.
                messages = messages + ChatMessage(
                    id = "local-${UUID.randomUUID()}",
                    senderId = tokenManager.userId ?: "",
                    body = trimmed,
                    createdAt = java.time.Instant.now().toString(),
                    isMine = true,
                    senderDisplayName = tokenManager.username,
                )
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ارسال پیام"
            } finally {
                isSending = false
            }
        }
    }
}

/**
 * ViewModel چت کلن. برخلاف چت خصوصی، بک‌اند خودِ فرستنده رو هم در broadcast
 * چت کلن شامل می‌کنه (emitToClanMembers)، پس نیازی به echo محلی نیست - فقط
 * منتظر رویداد سوکت می‌مونیم.
 */
class ClanChatViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val chatRepository = app.container.chatRepository
    private val clanRepository = app.container.clanRepository
    private val socketManager = app.container.socketManager
    private val tokenManager = app.container.tokenManager

    var clanId: String = ""
        private set

    var messages by mutableStateOf<List<ChatMessage>>(emptyList())
        private set

    var isLoading by mutableStateOf(false)
        private set

    var isSending by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    private var memberNames: Map<String, String> = emptyMap()
    private var listenerStarted = false

    fun start(clanId: String) {
        this.clanId = clanId
        socketManager.connect()

        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                val details = clanRepository.getClanDetails(clanId)
                memberNames = details.members.associate { it.userId to it.displayName }
                messages = chatRepository.getClanHistory(
                    clanId = clanId,
                    myUserId = tokenManager.userId ?: "",
                    memberNames = memberNames,
                )
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت چت کلن"
            } finally {
                isLoading = false
            }
        }

        if (!listenerStarted) {
            listenerStarted = true
            viewModelScope.launch {
                socketManager.clanMessageReceived.collect { incoming ->
                    val newMessage = ChatMessage(
                        id = incoming.id,
                        senderId = incoming.senderId,
                        body = incoming.body,
                        createdAt = incoming.createdAt,
                        isMine = incoming.senderId == tokenManager.userId,
                        senderDisplayName = memberNames[incoming.senderId],
                    )
                    if (messages.none { it.id == newMessage.id }) {
                        messages = messages + newMessage
                    }
                }
            }
        }
    }

    fun sendMessage(body: String) {
        val trimmed = body.trim()
        if (trimmed.isBlank() || isSending) return

        viewModelScope.launch {
            isSending = true
            errorMessage = null
            try {
                socketManager.sendClanMessage(trimmed)
                // نیازی به echo محلی نیست - broadcast کلن شامل خودمون هم می‌شه
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ارسال پیام"
            } finally {
                isSending = false
            }
        }
    }
}