package com.hokm.platform.ui.social

import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.MilitaryTech
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.hokm.platform.ui.chat.ClanChatScreen
import com.hokm.platform.ui.chat.DirectChatScreen
import com.hokm.platform.ui.chat.DirectMessagesScreen
import com.hokm.platform.ui.clan.ClanScreen
import com.hokm.platform.ui.friends.FriendsScreen
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Blue700
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900

/**
 * تب «اجتماعی» - یک منوی میانی با سه کارت بزرگ (دوستان/کلن/پیام‌ها)، دقیقاً
 * مثل زیرتب‌های اجتماعی در کلش رویال. ناوبری داخلی این تب مستقل از بقیه‌ی
 * اپه: برگشتن از یک زیرصفحه فقط به منوی همین تب برمی‌گرده، نه به تب دیگه.
 */
@Composable
fun SocialScreen() {
    var destination by rememberSaveableSocialDestination()
    val backDestination = destination.backDestination()

    BackHandler(enabled = backDestination != null) {
        backDestination?.let { destination = it }
    }

    when (val current = destination) {
        is SocialDestination.Menu -> SocialMenuContent(
            onNavigateToFriends = { destination = SocialDestination.Friends },
            onNavigateToClan = { destination = SocialDestination.Clan },
            onNavigateToMessages = { destination = SocialDestination.Messages },
        )

        is SocialDestination.Friends -> FriendsScreen(
            onBack = { destination = SocialDestination.Menu },
            onOpenDirectChat = { userId, displayName ->
                destination = SocialDestination.DirectChat(userId, displayName, DirectChatOrigin.FRIENDS)
            },
        )

        is SocialDestination.Clan -> ClanScreen(
            onBack = { destination = SocialDestination.Menu },
            onOpenClanChat = { clanId, clanName ->
                destination = SocialDestination.ClanChat(clanId, clanName)
            },
        )

        is SocialDestination.Messages -> DirectMessagesScreen(
            onBack = { destination = SocialDestination.Menu },
            onOpenConversation = { userId, displayName ->
                destination = SocialDestination.DirectChat(userId, displayName, DirectChatOrigin.MESSAGES)
            },
        )

        is SocialDestination.DirectChat -> DirectChatScreen(
            otherUserId = current.userId,
            otherDisplayName = current.displayName,
            onBack = { destination = current.backDestination() ?: SocialDestination.Menu },
        )

        is SocialDestination.ClanChat -> ClanChatScreen(
            clanId = current.clanId,
            clanName = current.clanName,
            onBack = { destination = current.backDestination() ?: SocialDestination.Menu },
        )
    }
}

private val socialDestinationSaver = Saver<SocialDestination, Bundle>(
    save = { destination ->
        Bundle().apply {
            when (destination) {
                SocialDestination.Menu -> putString("destination", "menu")
                SocialDestination.Friends -> putString("destination", "friends")
                SocialDestination.Clan -> putString("destination", "clan")
                SocialDestination.Messages -> putString("destination", "messages")
                is SocialDestination.DirectChat -> {
                    putString("destination", "direct-chat")
                    putString("userId", destination.userId)
                    putString("displayName", destination.displayName)
                    putString("origin", destination.origin.name)
                }
                is SocialDestination.ClanChat -> {
                    putString("destination", "clan-chat")
                    putString("clanId", destination.clanId)
                    putString("clanName", destination.clanName)
                }
            }
        }
    },
    restore = { saved ->
        when (saved.getString("destination")) {
            "friends" -> SocialDestination.Friends
            "clan" -> SocialDestination.Clan
            "messages" -> SocialDestination.Messages
            "direct-chat" -> {
                val origin = saved.getString("origin")?.let { value ->
                    DirectChatOrigin.entries.firstOrNull { it.name == value }
                } ?: DirectChatOrigin.MESSAGES
                val userId = saved.getString("userId")
                val displayName = saved.getString("displayName")
                if (userId != null && displayName != null) SocialDestination.DirectChat(userId, displayName, origin)
                else SocialDestination.Menu
            }
            "clan-chat" -> {
                val clanId = saved.getString("clanId")
                val clanName = saved.getString("clanName")
                if (clanId != null && clanName != null) SocialDestination.ClanChat(clanId, clanName)
                else SocialDestination.Menu
            }
            else -> SocialDestination.Menu
        }
    },
)

@Composable
private fun rememberSaveableSocialDestination() =
    rememberSaveable(stateSaver = socialDestinationSaver) { mutableStateOf<SocialDestination>(SocialDestination.Menu) }

@Composable
private fun SocialMenuContent(
    onNavigateToFriends: () -> Unit,
    onNavigateToClan: () -> Unit,
    onNavigateToMessages: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        Column(modifier = Modifier.fillMaxSize().padding(horizontal = 24.dp)) {
            Spacer(modifier = Modifier.height(28.dp))

            Text(
                text = "اجتماعی",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )

            Spacer(modifier = Modifier.height(20.dp))

            SocialMenuCard(
                icon = Icons.Filled.Groups,
                title = "دوستان",
                subtitle = "لیست دوستان، درخواست‌ها و دعوت به بازی",
                accentColor = Blue500,
                onClick = onNavigateToFriends,
            )

            Spacer(modifier = Modifier.height(14.dp))

            SocialMenuCard(
                icon = Icons.Filled.MilitaryTech,
                title = "کلن",
                subtitle = "عضویت، جنگ کلن و رتبه‌بندی هفتگی",
                accentColor = Color(0xFFCD7F32),
                onClick = onNavigateToClan,
            )

            Spacer(modifier = Modifier.height(14.dp))

            SocialMenuCard(
                icon = Icons.AutoMirrored.Filled.Chat,
                title = "پیام‌ها",
                subtitle = "گفتگوی خصوصی با دوستانت",
                accentColor = Blue700,
                onClick = onNavigateToMessages,
            )
        }
    }
}

@Composable
private fun SocialMenuCard(
    icon: ImageVector,
    title: String,
    subtitle: String,
    accentColor: Color,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 18.dp, horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(accentColor.copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = icon, contentDescription = null, tint = accentColor)
            }
            Spacer(modifier = Modifier.width(16.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}
