package com.hokm.platform

import android.app.Application
import com.hokm.platform.di.AppContainer

class HokmApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
