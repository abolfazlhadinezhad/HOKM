package com.hokm.platform.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.QueueType
import com.hokm.platform.ui.game.GameScreen
import com.hokm.platform.ui.login.LoginScreen
import com.hokm.platform.ui.login.OtpScreen
import com.hokm.platform.ui.matchmaking.MatchmakingScreen
import com.hokm.platform.ui.menu.MenuScreen
import com.hokm.platform.ui.rank.RankScreen
import com.hokm.platform.ui.room.RoomScreen

object Routes {
    const val LOGIN = "login"
    const val OTP = "otp/{phoneNumber}"
    const val MENU = "menu"
    const val ROOM = "room/{roomId}?mode={mode}"
    const val GAME = "game/{roomId}"
    const val RANK = "rank"
    const val MATCHMAKING = "matchmaking/{queueType}"

    fun otp(phoneNumber: String) = "otp/$phoneNumber"
    // mode مثلاً "AI"، "CASUAL"، "MATCHMAKING_CASUAL" یا "MATCHMAKING_RANKED" - برای
    // این‌که RoomScreen بدونه آیا اتاق سریع در برابر ربات‌ها یا حاصل صف matchmaking
    // هست (که باید اتاق انتظار/کد دعوت رو نشون نده و مستقیم بره تو بازی) یا نه.
    fun room(roomId: String, mode: String = "CASUAL") = "room/$roomId?mode=$mode"
    fun game(roomId: String) = "game/$roomId"
    fun matchmaking(queueType: QueueType) = "matchmaking/${queueType.raw}"
}

@Composable
fun HokmNavGraph() {
    val navController = rememberNavController()
    val app = LocalContext.current.applicationContext as HokmApp
    var startDestination by remember { mutableStateOf<String?>(null) }

    // اگه توکن معتبر از قبل ذخیره شده، مستقیم برو منو - نیازی به لاگین دوباره نیست
    LaunchedEffect(Unit) {
        startDestination = if (app.container.tokenManager.hasTokens()) {
            Routes.MENU
        } else {
            Routes.LOGIN
        }
    }

    if (startDestination == null) return

    NavHost(
        navController = navController,
        startDestination = startDestination!!,
    ) {
        composable(Routes.LOGIN) {
            LoginScreen(
                onOtpSent = { phoneNumber ->
                    navController.navigate(Routes.otp(phoneNumber))
                },
                onLoginSuccess = {
                    navController.navigate(Routes.MENU) {
                        popUpTo(Routes.LOGIN) { inclusive = true }
                    }
                },
            )
        }

        composable(
            route = Routes.OTP,
            arguments = listOf(navArgument("phoneNumber") { type = NavType.StringType }),
        ) { backStackEntry ->
            val phoneNumber = backStackEntry.arguments?.getString("phoneNumber") ?: ""
            OtpScreen(
                phoneNumber = phoneNumber,
                onLoginSuccess = {
                    navController.navigate(Routes.MENU) {
                        popUpTo(Routes.LOGIN) { inclusive = true }
                    }
                },
            )
        }

        composable(Routes.MENU) {
            MenuScreen(
                onNavigateToRoom = { roomId, mode ->
                    navController.navigate(Routes.room(roomId, mode))
                },
                onNavigateToMatchmaking = { queueType ->
                    navController.navigate(Routes.matchmaking(queueType))
                },
                onNavigateToRank = {
                    navController.navigate(Routes.RANK)
                },
                onLogout = {
                    navController.navigate(Routes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                    }
                },
            )
        }

        composable(Routes.RANK) {
            RankScreen(
                onBack = { navController.popBackStack() },
            )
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
                    // MATCHMAKING رو از پشته حذف می‌کنیم - با دکمه‌ی Back از RoomScreen
                    // نباید کاربر به صفحه‌ی جست‌وجوی «مرده» برگرده.
                    navController.navigate(Routes.room(roomId, roomMode)) {
                        popUpTo(Routes.MATCHMAKING) { inclusive = true }
                    }
                },
                onCancel = {
                    navController.popBackStack()
                },
            )
        }

        composable(
            route = Routes.ROOM,
            arguments = listOf(
                navArgument("roomId") { type = NavType.StringType },
                navArgument("mode") {
                    type = NavType.StringType
                    defaultValue = "CASUAL"
                },
            ),
        ) { backStackEntry ->
            val roomId = backStackEntry.arguments?.getString("roomId") ?: ""
            val mode = backStackEntry.arguments?.getString("mode") ?: "CASUAL"
            RoomScreen(
                roomId = roomId,
                mode = mode,
                onGameStarted = { gameRoomId ->
                    // ROOM رو از پشته حذف می‌کنیم، وگرنه با دکمه‌ی Back از GameScreen
                    // به یک RoomScreen «مرده» با state قدیمی برمی‌گردیم.
                    navController.navigate(Routes.game(gameRoomId)) {
                        popUpTo(Routes.ROOM) { inclusive = true }
                    }
                },
                onLeaveRoom = {
                    navController.popBackStack()
                },
            )
        }

        composable(
            route = Routes.GAME,
            arguments = listOf(navArgument("roomId") { type = NavType.StringType }),
        ) { backStackEntry ->
            val roomId = backStackEntry.arguments?.getString("roomId") ?: ""
            GameScreen(
                roomId = roomId,
                onLeaveGame = {
                    navController.popBackStack()
                },
            )
        }
    }
}