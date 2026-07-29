package com.hokm.platform.ui.main

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.hokm.platform.domain.QueueType
import com.hokm.platform.ui.menu.MenuScreen
import com.hokm.platform.ui.rank.RankScreen
import com.hokm.platform.ui.settings.ProfileScreen
import com.hokm.platform.ui.shop.ShopScreen
import com.hokm.platform.ui.social.SocialScreen
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900

private object TabRoutes {
    const val HOME = "tab_home"
    const val SHOP = "tab_shop"
    const val RANK = "tab_rank"
    const val SOCIAL = "tab_social"
    const val PROFILE = "tab_profile"
}

private data class BottomTab(
    val route: String,
    val label: String,
    val icon: ImageVector,
)

private val bottomTabs = listOf(
    BottomTab(TabRoutes.HOME, "بازی", Icons.Filled.SportsEsports),
    BottomTab(TabRoutes.SHOP, "شاپ", Icons.Filled.ShoppingBag),
    BottomTab(TabRoutes.RANK, "رتبه", Icons.Filled.EmojiEvents),
    BottomTab(TabRoutes.SOCIAL, "اجتماعی", Icons.AutoMirrored.Filled.Chat),
    BottomTab(TabRoutes.PROFILE, "پروفایل", Icons.Filled.Person),
)

/**
 * صفحه‌ی اصلی اپ بعد از لانچ - یک Scaffold با Bottom Navigation شامل پنج تب
 * (به سبک کلش رویال): بازی، شاپ، رتبه، اجتماعی، پروفایل. مسیرهایی که باید
 * روی کل صفحه (بالای نوار پایین) باز بشن - مثل اتاق بازی، matchmaking، کیف‌پول
 * تمام‌صفحه یا ورود با شماره - از بیرون این Composable و با outerNavController
 * مدیریت می‌شن؛ این تابع فقط مسئول ۵ تب و ناوبری بین‌شونه.
 */
@Composable
fun MainTabScreen(
    onNavigateToRoom: (roomId: String, mode: String) -> Unit,
    onNavigateToMatchmaking: (QueueType) -> Unit,
    onNavigateToWallet: () -> Unit,
    onNavigateToGemStore: () -> Unit,
    onNavigateToLinkPhone: () -> Unit,
    onNavigateToTutorial: () -> Unit,
    onSessionExpired: () -> Unit,
) {
    val tabNavController = rememberNavController()

    Scaffold(
        containerColor = Dark900,
        bottomBar = {
            HokmBottomBar(tabNavController)
        },
    ) { innerPadding ->
        NavHost(
            navController = tabNavController,
            startDestination = TabRoutes.HOME,
            modifier = Modifier.padding(bottom = innerPadding.calculateBottomPadding()),
        ) {
            composable(TabRoutes.HOME) {
                MenuScreen(
                    onNavigateToRoom = onNavigateToRoom,
                    onNavigateToMatchmaking = onNavigateToMatchmaking,
                    onNavigateToTutorial = onNavigateToTutorial,
                    onSessionExpired = onSessionExpired,
                )
            }

            composable(TabRoutes.SHOP) {
                ShopScreen(
                    onBack = { tabNavController.navigateToTab(TabRoutes.HOME) },
                    onNavigateToWallet = onNavigateToWallet,
                    onNavigateToGemStore = onNavigateToGemStore,
                )
            }

            composable(TabRoutes.RANK) {
                RankScreen(
                    onBack = { tabNavController.navigateToTab(TabRoutes.HOME) },
                )
            }

            composable(TabRoutes.SOCIAL) {
                SocialScreen()
            }

            composable(TabRoutes.PROFILE) {
                ProfileScreen(
                    onNavigateToLinkPhone = onNavigateToLinkPhone,
                    onNavigateToWallet = onNavigateToWallet,
                    onLogout = onSessionExpired,
                )
            }
        }
    }
}

@Composable
private fun HokmBottomBar(tabNavController: NavHostController) {
    val backStackEntry by tabNavController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    NavigationBar(containerColor = Dark800) {
        bottomTabs.forEach { tab ->
            NavigationBarItem(
                selected = currentRoute == tab.route,
                onClick = { tabNavController.navigateToTab(tab.route) },
                icon = { Icon(imageVector = tab.icon, contentDescription = tab.label) },
                label = { Text(text = tab.label, style = MaterialTheme.typography.labelSmall) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = Blue500,
                    selectedTextColor = Blue500,
                    indicatorColor = Blue500.copy(alpha = 0.15f),
                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                ),
            )
        }
    }
}

/**
 * ناوبری بین تب‌های پایینی - state هر تب (مثل اسکرول یا فرم پرشده) با
 * saveState/restoreState حفظ می‌شه، و launchSingleTop از انباشته شدن چند
 * کپی از یک تب روی هم جلوگیری می‌کنه. دقیقاً همون الگوی استاندارد Compose
 * برای bottom navigation چندتبی.
 */
private fun NavHostController.navigateToTab(route: String) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) {
            saveState = true
        }
        launchSingleTop = true
        restoreState = true
    }
}
