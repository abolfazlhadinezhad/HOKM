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
import com.hokm.platform.ui.chat.ClanChatScreen
import com.hokm.platform.ui.chat.DirectChatScreen
import com.hokm.platform.ui.chat.DirectMessagesScreen
import com.hokm.platform.ui.clan.ClanScreen
import com.hokm.platform.ui.friends.FriendsScreen
import com.hokm.platform.ui.game.GameScreen
import com.hokm.platform.ui.login.LoginScreen
import com.hokm.platform.ui.login.OtpScreen
import com.hokm.platform.ui.matchmaking.MatchmakingScreen
import com.hokm.platform.ui.menu.MenuScreen
import com.hokm.platform.ui.rank.RankScreen
import com.hokm.platform.ui.room.RoomScreen
import com.hokm.platform.ui.shop.ShopScreen
import com.hokm.platform.ui.wallet.GemStoreScreen
import com.hokm.platform.ui.wallet.WalletScreen
import java.net.URLDecoder
import java.net.URLEncoder

object Routes {
    const val LOGIN = "login"
    const val OTP = "otp/{phoneNumber}"
    const val MENU = "menu"
    const val ROOM = "room/{roomId}?mode={mode}"
    const val GAME = "game/{roomId}"
    const val RANK = "rank"
    const val MATCHMAKING = "matchmaking/{queueType}"
    const val WALLET = "wallet"
    const val SHOP = "shop"
    const val GEM_STORE = "gem_store"
    const val FRIENDS = "friends"
    const val CLAN = "clan"
    const val DIRECT_MESSAGES = "direct_messages"
    const val DIRECT_CHAT = "direct_chat/{userId}?displayName={displayName}"
    const val CLAN_CHAT = "clan_chat/{clanId}?clanName={clanName}"

    fun otp(phoneNumber: String) = "otp/$phoneNumber"
    // mode مثلاً "AI"، "CASUAL"، "MATCHMAKING_CASUAL" یا "MATCHMAKING_RANKED" - برای
    // این‌که RoomScreen بدونه آیا اتاق سریع در برابر ربات‌ها یا حاصل صف matchmaking
    // هست (که باید اتاق انتظار/کد دعوت رو نشون نده و مستقیم بره تو بازی) یا نه.
    fun room(roomId: String, mode: String = "CASUAL") = "room/$roomId?mode=$mode"
    fun game(roomId: String) = "game/$roomId"
    fun matchmaking(queueType: QueueType) = "matchmaking/${queueType.raw}"
    fun directChat(userId: String, displayName: String) =
        "direct_chat/$userId?displayName=${URLEncoder.encode(displayName, "UTF-8")}"
    fun clanChat(clanId: String, clanName: String) =
        "clan_chat/$clanId?clanName=${URLEncoder.encode(clanName, "UTF-8")}"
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
                onNavigateToWallet = {
                    navController.navigate(Routes.WALLET)
                },
                onNavigateToShop = {
                    navController.navigate(Routes.SHOP)
                },
                onNavigateToFriends = {
                    navController.navigate(Routes.FRIENDS)
                },
                onNavigateToClan = {
                    navController.navigate(Routes.CLAN)
                },
                onNavigateToMessages = {
                    navController.navigate(Routes.DIRECT_MESSAGES)
                },
                onLogout = {
                    navController.navigate(Routes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                    }
                },
            )
        }

        composable(Routes.FRIENDS) {
            FriendsScreen(
                onBack = { navController.popBackStack() },
                onOpenDirectChat = { userId, displayName ->
                    navController.navigate(Routes.directChat(userId, displayName))
                },
            )
        }

        composable(Routes.CLAN) {
            ClanScreen(
                onBack = { navController.popBackStack() },
                onOpenClanChat = { clanId, clanName ->
                    navController.navigate(Routes.clanChat(clanId, clanName))
                },
            )
        }

        composable(Routes.DIRECT_MESSAGES) {
            DirectMessagesScreen(
                onBack = { navController.popBackStack() },
                onOpenConversation = { userId, displayName ->
                    navController.navigate(Routes.directChat(userId, displayName))
                },
            )
        }

        composable(
            route = Routes.DIRECT_CHAT,
            arguments = listOf(
                navArgument("userId") { type = NavType.StringType },
                navArgument("displayName") {
                    type = NavType.StringType
                    defaultValue = ""
                },
            ),
        ) { backStackEntry ->
            val userId = backStackEntry.arguments?.getString("userId") ?: ""
            val displayNameRaw = backStackEntry.arguments?.getString("displayName") ?: ""
            val displayName = try {
                URLDecoder.decode(displayNameRaw, "UTF-8")
            } catch (e: Exception) {
                displayNameRaw
            }
            DirectChatScreen(
                otherUserId = userId,
                otherDisplayName = displayName.ifBlank { "کاربر" },
                onBack = { navController.popBackStack() },
            )
        }

        composable(
            route = Routes.CLAN_CHAT,
            arguments = listOf(
                navArgument("clanId") { type = NavType.StringType },
                navArgument("clanName") {
                    type = NavType.StringType
                    defaultValue = ""
                },
            ),
        ) { backStackEntry ->
            val clanId = backStackEntry.arguments?.getString("clanId") ?: ""
            val clanNameRaw = backStackEntry.arguments?.getString("clanName") ?: ""
            val clanName = try {
                URLDecoder.decode(clanNameRaw, "UTF-8")
            } catch (e: Exception) {
                clanNameRaw
            }
            ClanChatScreen(
                clanId = clanId,
                clanName = clanName.ifBlank { "کلن" },
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.RANK) {
            RankScreen(
                onBack = { navController.popBackStack() },
            )
        }

        composable(Routes.WALLET) {
            WalletScreen(
                onBack = { navController.popBackStack() },
                onNavigateToShop = {
                    navController.navigate(Routes.SHOP)
                },
                onNavigateToGemStore = {
                    navController.navigate(Routes.GEM_STORE)
                },
            )
        }

        composable(Routes.SHOP) {
            ShopScreen(
                onBack = { navController.popBackStack() },
                onNavigateToWallet = {
                    navController.navigate(Routes.WALLET)
                },
                onNavigateToGemStore = {
                    navController.navigate(Routes.GEM_STORE)
                },
            )
        }

        composable(Routes.GEM_STORE) {
            GemStoreScreen(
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