package com.hokm.platform.ui.rank

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.Leaderboard
import com.hokm.platform.domain.RankSummary
import kotlinx.coroutines.launch

enum class LeaderboardTab { GLOBAL, FRIENDS }

class RankViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val rankRepository = app.container.rankRepository

    var mySummary by mutableStateOf<RankSummary?>(null)
        private set

    var isLoadingSummary by mutableStateOf(false)
        private set

    var selectedTab by mutableStateOf(LeaderboardTab.GLOBAL)
        private set

    var globalLeaderboard by mutableStateOf<Leaderboard?>(null)
        private set

    var friendsLeaderboard by mutableStateOf<Leaderboard?>(null)
        private set

    var isLoadingLeaderboard by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    /** بارگذاری آمار من + لیدربرد جهانی (تب پیش‌فرض). idempotent - اگه قبلاً لود شده دوباره صدا نمی‌زنه. */
    fun loadInitial() {
        if (mySummary != null) return
        loadMySummary()
        loadLeaderboard(LeaderboardTab.GLOBAL)
    }

    fun refresh() {
        loadMySummary()
        loadLeaderboard(selectedTab, forceReload = true)
    }

    fun selectTab(tab: LeaderboardTab) {
        if (selectedTab == tab) return
        selectedTab = tab
        loadLeaderboard(tab)
    }

    private fun loadMySummary() {
        viewModelScope.launch {
            isLoadingSummary = true
            errorMessage = null
            try {
                mySummary = rankRepository.getMyRank()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت رتبه"
            } finally {
                isLoadingSummary = false
            }
        }
    }

    private fun loadLeaderboard(tab: LeaderboardTab, forceReload: Boolean = false) {
        val alreadyLoaded = when (tab) {
            LeaderboardTab.GLOBAL -> globalLeaderboard != null
            LeaderboardTab.FRIENDS -> friendsLeaderboard != null
        }
        if (alreadyLoaded && !forceReload) return

        viewModelScope.launch {
            isLoadingLeaderboard = true
            errorMessage = null
            try {
                val result = when (tab) {
                    LeaderboardTab.GLOBAL -> rankRepository.getGlobalLeaderboard()
                    LeaderboardTab.FRIENDS -> rankRepository.getFriendsLeaderboard()
                }
                when (tab) {
                    LeaderboardTab.GLOBAL -> globalLeaderboard = result
                    LeaderboardTab.FRIENDS -> friendsLeaderboard = result
                }
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت لیدربرد"
            } finally {
                isLoadingLeaderboard = false
            }
        }
    }
}
