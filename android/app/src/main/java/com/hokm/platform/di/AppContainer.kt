package com.hokm.platform.di

import android.content.Context
import com.hokm.platform.data.remote.ApiClient
import com.hokm.platform.data.remote.AuthApi
import com.hokm.platform.data.remote.EconomyApi
import com.hokm.platform.data.remote.RankApi
import com.hokm.platform.data.repository.AuthRepository
import com.hokm.platform.data.repository.EconomyRepository
import com.hokm.platform.data.repository.RankRepository
import com.hokm.platform.data.socket.SocketManager
import com.hokm.platform.util.TokenManager

class AppContainer(context: Context) {
    val tokenManager = TokenManager(context)

    private val authApi: AuthApi = ApiClient.create(tokenManager)
    private val rankApi: RankApi = ApiClient.createRankApi(tokenManager)
    private val economyApi: EconomyApi = ApiClient.createEconomyApi(tokenManager)

    val authRepository = AuthRepository(authApi, tokenManager)
    val rankRepository = RankRepository(rankApi)
    val economyRepository = EconomyRepository(economyApi)

    val socketManager = SocketManager(tokenManager)
}