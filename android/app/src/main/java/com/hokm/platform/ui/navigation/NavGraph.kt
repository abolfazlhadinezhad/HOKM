package com.hokm.platform.ui.navigation

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.QueueType
import com.hokm.platform.ui.game.GameScreen
import com.hokm.platform.ui.game.TutorialScreen
import com.hokm.platform.ui.main.MainTabScreen
import com.hokm.platform.ui.matchmaking.MatchmakingScreen
import com.hokm.platform.ui.room.RoomScreen
import com.hokm.platform.ui.settings.LinkPhoneOtpScreen
import com.hokm.platform.ui.settings.LinkPhoneScreen
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.wallet.GemStoreScreen
import com.hokm.platform.ui.wallet.WalletScreen
import java.net.URLEncoder

object Routes {
    const val HOME = "home"
    const val ROOM = "room/{roomId}?mode={mode}"
    const val GAME = "game/{roomId}"
    const val TUTORIAL = "tutorial"
    const val MATCHMAKING = "matchmaking/{queueType}"
    const val WALLET = "wallet"
    const val SHOP_GEM_STORE = "gem_store"
    const val LINK_PHONE = "link_phone"
    const val LINK_PHONE_OTP = "link_phone_otp/{phoneNumber}"

    // mode مثلاً "AI"، "CASUAL"، "MATCHMAKING_CASUAL" یا "MATCHMAKING_RANKED" - برای
    // این‌که RoomScreen بدونه آیا اتاق سریع در برابر ربات‌ها یا حاصل صف matchmaking
    // هست (که باید اتاق انتظار/کد دعوت رو نشون نده و مستقیم بره تو بازی) یا نه.
    fun room(roomId: String, mode: String = "CASUAL") = "room/$roomId?mode=$mode"
    fun game(roomId: String) = "game/$roomId"
    fun matchmaking(queueType: QueueType) = "matchmaking/${queueType.raw}"
    fun linkPhoneOtp(phoneNumber: String) =
        "link_phone_otp/${URLEncoder.encode(phoneNumber, "UTF-8")}"
}

/**
 * ریشه‌ی ناوبری اپ. برخلاف قبل که همیشه با صفحه‌ی لاگین شروع می‌شد، الان اپ
 * مستقیم بعد از لانچ می‌ره تو بازی: اگه توکن ذخیره‌شده نباشه، اول به‌صورت
 * خودکار (بدون هیچ فرم یا ورودی از کاربر) با ورود مهمان یک حساب می‌سازه، بعد
 * مستقیم HOME (تب‌های اصلی، شامل «بازی») باز می‌شه. ورود واقعی با شماره فقط
 * از تب پروفایل، هر وقت خودِ کاربر خواست، در دسترسه.
 */
@Composable
fun HokmNavGraph() {
    val navController = rememberNavController()
    val app = LocalContext.current.applicationContext as HokmApp
    var isReady by remember { mutableStateOf(false) }
    // هر بار که این کلید عوض بشه (مثلاً بعد از logout یا انقضای توکن)، دوباره
    // isReady=false می‌شه و LaunchedEffect زیر از نو یک ورود مهمان می‌زنه - این
    // تنها راهیه که کاربر بدون دیدن هیچ فرمی همیشه یه حساب معتبر داشته باشه.
    var reAuthKey by remember { mutableStateOf(0) }

    LaunchedEffect(reAuthKey) {
        isReady = false
        if (!app.container.tokenManager.hasTokens()) {
            try {
                app.container.authRepository.loginAsGuest()
            } catch (_: Exception) {
                // شکست ورود مهمان (مثلاً بی‌اینترنتی موقع اولین اجرا) - همچنان وارد
                // HOME می‌شیم؛ صفحات داخلی که به توکن نیاز دارن با sessionExpired
                // دوباره همین جریان رو (با تغییر reAuthKey) راه می‌ندازن.
            }
        }
        isReady = true
    }

    if (!isReady) {
        Box(
            modifier = Modifier.fillMaxSize().background(Dark900),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator()
        }
        return
    }

    NavHost(navController = navController, startDestination = Routes.HOME) {
        composable(Routes.HOME) {
            MainTabScreen(
                onNavigateToRoom = { roomId, mode -> navController.navigate(Routes.room(roomId, mode)) },
                onNavigateToMatchmaking = { queueType -> navController.navigate(Routes.matchmaking(queueType)) },
                onNavigateToWallet = { navController.navigate(Routes.WALLET) },
                onNavigateToGemStore = { navController.navigate(Routes.SHOP_GEM_STORE) },
                onNavigateToLinkPhone = { navController.navigate(Routes.LINK_PHONE) },
                onNavigateToTutorial = { navController.navigate(Routes.TUTORIAL) },
                onSessionExpired = {
                    // توکن دیگه معتبر نیست (یا کاربر دستی خروج زد) - به‌جای برگردوندن
                    // به یک فرم لاگین، بی‌صدا یه حساب مهمان تازه می‌سازیم و همینجا
                    // تو HOME می‌مونیم؛ کاربر اصلاً نباید حس کنه از اپ بیرون رفته.
                    navController.navigate(Routes.HOME) { popUpTo(0) { inclusive = true } }
                    reAuthKey++
                },
            )
        }

        composable(Routes.LINK_PHONE) {
            LinkPhoneScreen(
                onBack = { navController.popBackStack() },
                onPhoneVerified = { phoneNumber -> navController.navigate(Routes.linkPhoneOtp(phoneNumber)) },
            )
        }

        composable(
            route = Routes.LINK_PHONE_OTP,
            arguments = listOf(navArgument("phoneNumber") { type = NavType.StringType }),
        ) { backStackEntry ->
            val phoneNumber = backStackEntry.arguments?.getString("phoneNumber") ?: ""
            LinkPhoneOtpScreen(
                phoneNumber = phoneNumber,
                onBack = { navController.popBackStack() },
                onLinked = { navController.popBackStack(Routes.HOME, inclusive = false) },
            )
        }

        composable(Routes.WALLET) {
            WalletScreen(
                onBack = { navController.popBackStack() },
                onNavigateToShop = { navController.popBackStack(Routes.HOME, inclusive = false) },
                onNavigateToGemStore = { navController.navigate(Routes.SHOP_GEM_STORE) },
            )
        }

        composable(Routes.SHOP_GEM_STORE) {
            GemStoreScreen(onBack = { navController.popBackStack() })
        }

        composable(
            route = Routes.MATCHMAKING,
            arguments = listOf(navArgument("queueType") { type = NavType.StringType }),
        ) { backStackEntry ->
            val queueTypeRaw = backStackEntry.arguments?.getString("queueType") ?: QueueType.CASUAL.raw
            val queueType = QueueType.entries.find { it.raw == queueTypeRaw } ?: QueueType.CASUAL
            val roomMode = if (queueType == QueueType.RANKED) "MATCHMAKING_RANKED" else "MATCHMAKING_CASUAL"
            MatchmakingScreen(
                queueType = queueType,
                onMatchFound = { roomId ->
                    navController.navigate(Routes.room(roomId, roomMode)) {
                        popUpTo(Routes.MATCHMAKING) { inclusive = true }
                    }
                },
                onCancel = { navController.popBackStack() },
            )
        }

        composable(
            route = Routes.ROOM,
            arguments = listOf(
                navArgument("roomId") { type = NavType.StringType },
                navArgument("mode") { type = NavType.StringType; defaultValue = "CASUAL" },
            ),
        ) { backStackEntry ->
            val roomId = backStackEntry.arguments?.getString("roomId") ?: ""
            val mode = backStackEntry.arguments?.getString("mode") ?: "CASUAL"
            RoomScreen(
                roomId = roomId,
                mode = mode,
                onGameStarted = { gameRoomId ->
                    navController.navigate(Routes.game(gameRoomId)) {
                        popUpTo(Routes.ROOM) { inclusive = true }
                    }
                },
                onLeaveRoom = { navController.popBackStack() },
            )
        }

        composable(
            route = Routes.GAME,
            arguments = listOf(navArgument("roomId") { type = NavType.StringType }),
        ) { backStackEntry ->
            val roomId = backStackEntry.arguments?.getString("roomId") ?: ""
            GameScreen(roomId = roomId, onLeaveGame = { navController.popBackStack() })
        }

        composable(Routes.TUTORIAL) {
            TutorialScreen(
                onExitTutorial = { navController.popBackStack() },
                onStartRealGame = {
                    navController.navigate(Routes.matchmaking(QueueType.CASUAL)) {
                        popUpTo(Routes.TUTORIAL) { inclusive = true }
                    }
                },
            )
        }
    }
}
