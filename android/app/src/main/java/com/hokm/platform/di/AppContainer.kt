package com.hokm.platform.di

import android.content.Context
import com.hokm.platform.data.remote.ApiClient
import com.hokm.platform.data.remote.AuthApi
import com.hokm.platform.data.remote.ChatApi
import com.hokm.platform.data.remote.ClanApi
import com.hokm.platform.data.remote.EconomyApi
import com.hokm.platform.data.remote.FriendApi
import com.hokm.platform.data.remote.RankApi
import com.hokm.platform.data.repository.AuthRepository
import com.hokm.platform.data.repository.ChatRepository
import com.hokm.platform.data.repository.ClanRepository
import com.hokm.platform.data.repository.EconomyRepository
import com.hokm.platform.data.repository.FriendRepository
import com.hokm.platform.data.repository.RankRepository
import com.hokm.platform.data.socket.SocketManager
import com.hokm.platform.util.TokenManager
import com.hokm.platform.voice.VoiceChatManager

class AppContainer(context: Context) {
    val tokenManager = TokenManager(context)

    private val authApi: AuthApi = ApiClient.create(tokenManager)
    private val rankApi: RankApi = ApiClient.createRankApi(tokenManager)
    private val economyApi: EconomyApi = ApiClient.createEconomyApi(tokenManager)
    private val friendApi: FriendApi = ApiClient.createFriendApi(tokenManager)
    private val clanApi: ClanApi = ApiClient.createClanApi(tokenManager)
    private val chatApi: ChatApi = ApiClient.createChatApi(tokenManager)

    val authRepository = AuthRepository(authApi, tokenManager)
    val rankRepository = RankRepository(rankApi)
    val economyRepository = EconomyRepository(economyApi)
    val friendRepository = FriendRepository(friendApi)
    val clanRepository = ClanRepository(clanApi)
    val chatRepository = ChatRepository(chatApi)

    val socketManager = SocketManager(tokenManager)

    // فاز ۱۲ - یک نمونه‌ی مشترک برای کل عمر اپ (نه هر screen)، چون راه‌اندازی
    // PeerConnectionFactory (فراخوانی JNI کتابخانه‌ی بومی WebRTC) کار سنگینیه
    // و نباید هر بار ورود/خروج از RoomScreen/GameScreen دوباره انجام بشه.
    val voiceChatManager = VoiceChatManager(context.applicationContext, socketManager)
}