package com.hokm.platform.ui.friends

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.Friend
import com.hokm.platform.domain.FriendRequestInfo
import kotlinx.coroutines.launch

enum class FriendsTab { FRIENDS, REQUESTS }

class FriendsViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val friendRepository = app.container.friendRepository
    private val socketManager = app.container.socketManager

    var selectedTab by mutableStateOf(FriendsTab.FRIENDS)
        private set

    var friends by mutableStateOf<List<Friend>>(emptyList())
        private set

    var incomingRequests by mutableStateOf<List<FriendRequestInfo>>(emptyList())
        private set

    var outgoingRequests by mutableStateOf<List<FriendRequestInfo>>(emptyList())
        private set

    var isLoading by mutableStateOf(false)
        private set

    /** userId ای که الان یک عملیات (قبول/رد/حذف/بلاک) روش در حال اجراست - برای لودینگ فقط همون ردیف. */
    var pendingId by mutableStateOf<String?>(null)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    var successMessage by mutableStateOf<String?>(null)
        private set

    init {
        // برای این‌که اعلان‌های real-time (درخواست جدید، قبول/ردشدن) وقتی
        // کاربر همین‌جا رو صفحه‌ی دوستانه، بلافاصله لیست‌ها رو تازه کنن.
        viewModelScope.launch {
            socketManager.friendRequestReceived.collect {
                loadIncomingRequests()
            }
        }
        viewModelScope.launch {
            socketManager.friendResponseEvent.collect { event ->
                successMessage = if (event.accepted) "درخواست دوستی‌ت قبول شد" else "درخواست دوستی‌ت رد شد"
                loadOutgoingRequests()
                if (event.accepted) loadFriends()
            }
        }
        viewModelScope.launch {
            socketManager.newFriendEvent.collect {
                successMessage = "یک دوست جدید اضافه شد"
                loadFriends()
                loadOutgoingRequests()
            }
        }
    }

    fun loadInitial() {
        socketManager.connect() // برای دریافت اعلان‌های real-time در حین بودن تو این صفحه
        loadFriends()
        loadIncomingRequests()
        loadOutgoingRequests()
    }

    fun selectTab(tab: FriendsTab) {
        selectedTab = tab
    }

    private fun loadFriends() {
        viewModelScope.launch {
            isLoading = true
            try {
                friends = friendRepository.listFriends()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت لیست دوستان"
            } finally {
                isLoading = false
            }
        }
    }

    private fun loadIncomingRequests() {
        viewModelScope.launch {
            try {
                incomingRequests = friendRepository.listIncomingRequests()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت درخواست‌های دریافتی"
            }
        }
    }

    private fun loadOutgoingRequests() {
        viewModelScope.launch {
            try {
                outgoingRequests = friendRepository.listOutgoingRequests()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت درخواست‌های ارسالی"
            }
        }
    }

    fun sendFriendRequest(receiverId: String) {
        if (receiverId.isBlank()) return
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                friendRepository.sendFriendRequest(receiverId.trim())
                successMessage = "درخواست دوستی ارسال شد"
                loadOutgoingRequests()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ارسال درخواست دوستی"
            } finally {
                isLoading = false
            }
        }
    }

    fun acceptRequest(requestId: String) {
        viewModelScope.launch {
            pendingId = requestId
            errorMessage = null
            try {
                friendRepository.acceptRequest(requestId)
                loadIncomingRequests()
                loadFriends()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در قبول درخواست"
            } finally {
                pendingId = null
            }
        }
    }

    fun declineRequest(requestId: String) {
        viewModelScope.launch {
            pendingId = requestId
            errorMessage = null
            try {
                friendRepository.declineRequest(requestId)
                loadIncomingRequests()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در رد درخواست"
            } finally {
                pendingId = null
            }
        }
    }

    fun cancelRequest(requestId: String) {
        viewModelScope.launch {
            pendingId = requestId
            errorMessage = null
            try {
                friendRepository.cancelRequest(requestId)
                loadOutgoingRequests()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در لغو درخواست"
            } finally {
                pendingId = null
            }
        }
    }

    fun removeFriend(friendUserId: String) {
        viewModelScope.launch {
            pendingId = friendUserId
            errorMessage = null
            try {
                friendRepository.removeFriend(friendUserId)
                loadFriends()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در حذف دوست"
            } finally {
                pendingId = null
            }
        }
    }

    fun blockUser(userId: String) {
        viewModelScope.launch {
            pendingId = userId
            errorMessage = null
            try {
                friendRepository.blockUser(userId)
                successMessage = "کاربر بلاک شد"
                loadFriends()
                loadIncomingRequests()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در بلاک کردن"
            } finally {
                pendingId = null
            }
        }
    }

    fun dismissMessages() {
        errorMessage = null
        successMessage = null
    }
}