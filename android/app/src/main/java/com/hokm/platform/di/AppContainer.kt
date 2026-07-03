package com.hokm.platform.di

import android.content.Context
import com.hokm.platform.data.remote.ApiClient
import com.hokm.platform.data.remote.AuthApi
import com.hokm.platform.data.repository.AuthRepository
import com.hokm.platform.data.socket.SocketManager
import com.hokm.platform.util.TokenManager

class AppContainer(context: Context) {
    val tokenManager = TokenManager(context)

    private val authApi: AuthApi = ApiClient.create(tokenManager)

    val authRepository = AuthRepository(authApi, tokenManager)

    val socketManager = SocketManager(tokenManager)
}
