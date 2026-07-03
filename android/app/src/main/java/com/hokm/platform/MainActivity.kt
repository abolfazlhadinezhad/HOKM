package com.hokm.platform

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.hokm.platform.ui.navigation.HokmNavGraph
import com.hokm.platform.ui.theme.HokmTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            HokmTheme {
                HokmNavGraph()
            }
        }
    }
}
