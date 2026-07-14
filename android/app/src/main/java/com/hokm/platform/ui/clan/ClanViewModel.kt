package com.hokm.platform.ui.clan

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.ClanDetails
import com.hokm.platform.domain.ClanRole
import com.hokm.platform.domain.ClanSummary
import com.hokm.platform.domain.ClanWeeklyLeaderboard
import com.hokm.platform.domain.MyClan
import kotlinx.coroutines.launch

/**
 * ViewModel صفحه‌ی کلن. دو حالت اصلی داره:
 * - عضو هیچ کلنی نیست → صفحه‌ی جست‌وجو/ساخت کلن
 * - عضو یک کلنه → جزئیات همون کلن (اعضا، نقش خودش، خروج/اخراج/تغییر نقش
 *   اگه رهبر/معاون باشه) + امتیاز هفتگی
 */
class ClanViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val clanRepository = app.container.clanRepository
    private val tokenManager = app.container.tokenManager

    val myUserId: String? get() = tokenManager.userId

    var myClan by mutableStateOf<MyClan?>(null)
        private set

    var clanDetails by mutableStateOf<ClanDetails?>(null)
        private set

    var searchQuery by mutableStateOf("")
        private set

    var searchResults by mutableStateOf<List<ClanSummary>>(emptyList())
        private set

    var weeklyLeaderboard by mutableStateOf<ClanWeeklyLeaderboard?>(null)
        private set

    var isLoading by mutableStateOf(false)
        private set

    var isSearching by mutableStateOf(false)
        private set

    /** true بعد از این‌که یک‌بار getMyClan تموم شده - برای نشون‌دادن لودینگ اولیه‌ی صحیح. */
    var hasLoadedMyClan by mutableStateOf(false)
        private set

    /** id هدف یک عملیات در حال اجرا - یا clanId (موقع پیوستن) یا userId (موقع اخراج/تغییر نقش/انتقال رهبری). */
    var pendingTargetId by mutableStateOf<String?>(null)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    var successMessage by mutableStateOf<String?>(null)
        private set

    val myRole: ClanRole? get() = myClan?.myRole
    val isLeader: Boolean get() = myRole == ClanRole.LEADER
    val canManageMembers: Boolean get() = myRole == ClanRole.LEADER

    fun loadInitial() {
        loadMyClan()
        loadWeeklyLeaderboard()
    }

    fun loadMyClan() {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                val clan = clanRepository.getMyClan()
                myClan = clan
                if (clan != null) {
                    clanDetails = clanRepository.getClanDetails(clan.id)
                } else {
                    clanDetails = null
                }
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت کلن"
            } finally {
                isLoading = false
                hasLoadedMyClan = true
            }
        }
    }

    fun loadWeeklyLeaderboard() {
        viewModelScope.launch {
            try {
                weeklyLeaderboard = clanRepository.getWeeklyLeaderboard()
            } catch (e: Exception) {
                // لیدربرد اختیاریه - خطاش نباید کل صفحه رو بلوکه کنه
            }
        }
    }

    fun updateSearchQuery(query: String) {
        searchQuery = query
    }

    fun searchClans() {
        viewModelScope.launch {
            isSearching = true
            errorMessage = null
            try {
                searchResults = clanRepository.searchClans(searchQuery.trim())
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در جست‌وجوی کلن‌ها"
            } finally {
                isSearching = false
            }
        }
    }

    fun createClan(name: String, tag: String, description: String?) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                myClan = clanRepository.createClan(name.trim(), tag.trim(), description?.trim()?.ifBlank { null })
                successMessage = "کلن با موفقیت ساخته شد"
                loadMyClan()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ساخت کلن"
            } finally {
                isLoading = false
            }
        }
    }

    fun joinClan(clanId: String) {
        viewModelScope.launch {
            pendingTargetId = clanId
            errorMessage = null
            try {
                clanRepository.joinClan(clanId)
                successMessage = "به کلن پیوستی"
                loadMyClan()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در پیوستن به کلن"
            } finally {
                pendingTargetId = null
            }
        }
    }

    fun leaveClan() {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                val disbanded = clanRepository.leaveClan()
                successMessage = if (disbanded) "کلن منحل شد" else "از کلن خارج شدی"
                myClan = null
                clanDetails = null
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در خروج از کلن"
            } finally {
                isLoading = false
            }
        }
    }

    fun kickMember(targetUserId: String) {
        viewModelScope.launch {
            pendingTargetId = targetUserId
            errorMessage = null
            try {
                clanRepository.kickMember(targetUserId)
                val clan = myClan
                if (clan != null) clanDetails = clanRepository.getClanDetails(clan.id)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در اخراج عضو"
            } finally {
                pendingTargetId = null
            }
        }
    }

    fun promoteToDeputy(targetUserId: String) = setMemberRole(targetUserId, ClanRole.DEPUTY)
    fun demoteToMember(targetUserId: String) = setMemberRole(targetUserId, ClanRole.MEMBER)

    private fun setMemberRole(targetUserId: String, role: ClanRole) {
        viewModelScope.launch {
            pendingTargetId = targetUserId
            errorMessage = null
            try {
                clanRepository.setMemberRole(targetUserId, role)
                val clan = myClan
                if (clan != null) clanDetails = clanRepository.getClanDetails(clan.id)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در تغییر نقش"
            } finally {
                pendingTargetId = null
            }
        }
    }

    fun transferLeadership(targetUserId: String) {
        viewModelScope.launch {
            pendingTargetId = targetUserId
            errorMessage = null
            try {
                clanRepository.transferLeadership(targetUserId)
                successMessage = "رهبری کلن منتقل شد"
                loadMyClan()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در انتقال رهبری"
            } finally {
                pendingTargetId = null
            }
        }
    }

    fun dismissMessages() {
        errorMessage = null
        successMessage = null
    }
}