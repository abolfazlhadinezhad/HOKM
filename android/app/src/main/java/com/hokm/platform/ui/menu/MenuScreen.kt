package com.hokm.platform.ui.menu

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Login
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Diamond
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Login
import androidx.compose.material.icons.filled.MilitaryTech
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.QueueType
import com.hokm.platform.domain.RankSummary
import com.hokm.platform.domain.WalletSummary
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Blue700
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green500
import com.hokm.platform.ui.theme.Yellow400

@Composable
fun MenuScreen(
    onNavigateToRoom: (String, String) -> Unit,
    onNavigateToMatchmaking: (QueueType) -> Unit,
    onNavigateToRank: () -> Unit,
    onNavigateToWallet: () -> Unit,
    onNavigateToShop: () -> Unit,
    onNavigateToFriends: () -> Unit,
    onNavigateToClan: () -> Unit,
    onNavigateToMessages: () -> Unit,
    onLogout: () -> Unit,
    viewModel: MenuViewModel = viewModel(),
) {
    var inviteCode by remember { mutableStateOf("") }
    var showBotDifficultyDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        viewModel.loadUser()
        viewModel.loadRankSummary()
        viewModel.loadWallet()
        // شروع گوش‌دادن به دعوت‌های مستقیم room:invite_received (فاز ۱۱) - قبلاً این
        // تابع هیچ‌جا صدا زده نمی‌شد، پس دعوت‌های دوستان هیچ‌وقت به کاربر نمی‌رسید.
        viewModel.startListeningForInvites()
    }

    // موجودی رو هر بار که منو دوباره resume می‌شه (مثلاً برگشت از شاپ/کیف‌پول بعد از
    // خرید یا claim جایزه‌ی روزانه) تازه کن، نه فقط یک‌بار موقع ورود اول به منو.
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val latestViewModel by rememberUpdatedState(viewModel)
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                latestViewModel.loadWallet()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    LaunchedEffect(viewModel.sessionExpired) {
        if (viewModel.sessionExpired) {
            onLogout()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(colors = listOf(Dark900, Dark800)),
            ),
    ) {
        // درخشش ملایم پشت لوگو - حس یک صفحه‌ی ورودی برند، نه یک فرم خام
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 40.dp)
                .size(260.dp)
                .background(
                    Brush.radialGradient(
                        colors = listOf(Blue500.copy(alpha = 0.28f), Color.Transparent),
                    ),
                ),
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(modifier = Modifier.height(48.dp))

            BrandHeader()

            Spacer(modifier = Modifier.height(28.dp))

            UserGreetingCard(
                username = viewModel.user?.username,
                isLoading = viewModel.isLoading && viewModel.user == null,
                rankSummary = viewModel.rankSummary,
                wallet = viewModel.wallet,
                onNavigateToRank = onNavigateToRank,
                onNavigateToWallet = onNavigateToWallet,
            )

            Spacer(modifier = Modifier.height(12.dp))

            RankAccessCard(
                rankSummary = viewModel.rankSummary,
                onClick = onNavigateToRank,
            )

            Spacer(modifier = Modifier.height(12.dp))

            ShopAccessCard(onClick = onNavigateToShop)

            Spacer(modifier = Modifier.height(12.dp))

            SocialAccessRow(
                onNavigateToFriends = onNavigateToFriends,
                onNavigateToClan = onNavigateToClan,
                onNavigateToMessages = onNavigateToMessages,
            )

            Spacer(modifier = Modifier.height(20.dp))

            PlayRankedCard(
                enabled = !viewModel.isLoading,
                onClick = { onNavigateToMatchmaking(QueueType.RANKED) },
            )

            Spacer(modifier = Modifier.height(12.dp))

            PlayCasualCard(
                enabled = !viewModel.isLoading,
                onClick = { onNavigateToMatchmaking(QueueType.CASUAL) },
            )

            Spacer(modifier = Modifier.height(12.dp))

            CreatePrivateRoomCard(
                enabled = !viewModel.isLoading,
                onClick = {
                    viewModel.createRoom(mode = "PRIVATE") { roomId -> onNavigateToRoom(roomId, "PRIVATE") }
                },
            )

            Spacer(modifier = Modifier.height(12.dp))

            PlayWithBotsCard(
                enabled = !viewModel.isLoading,
                onClick = { showBotDifficultyDialog = true },
            )

            Spacer(modifier = Modifier.height(16.dp))

            OrDivider()

            Spacer(modifier = Modifier.height(16.dp))

            JoinRoomCard(
                inviteCode = inviteCode,
                onInviteCodeChange = { inviteCode = it.uppercase() },
                enabled = !viewModel.isLoading,
                onJoin = {
                    viewModel.joinRoom(inviteCode) { roomId -> onNavigateToRoom(roomId, "PRIVATE") }
                },
            )

            AnimatedVisibility(visible = viewModel.errorMessage != null) {
                ErrorBanner(message = viewModel.errorMessage ?: "", modifier = Modifier.padding(top = 16.dp))
            }

            Spacer(modifier = Modifier.weight(1f))

            TextButton(onClick = { viewModel.logout(onLogout) }) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.Logout,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "خروج از حساب",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Spacer(modifier = Modifier.height(24.dp))
        }

        if (showBotDifficultyDialog) {
            BotDifficultyDialog(
                onDismiss = { showBotDifficultyDialog = false },
                onSelect = { difficulty ->
                    showBotDifficultyDialog = false
                    viewModel.createRoom(mode = "AI", botDifficulty = difficulty) { roomId ->
                        onNavigateToRoom(roomId, "AI")
                    }
                },
            )
        }

        // دعوت مستقیم یک دوست به room (فاز ۱۱ - room:invite_received). mode رو از
        // خودِ invite می‌خونیم چون acceptInvite با موفقیت pendingInvite رو null
        // می‌کنه و فقط roomId رو به onSuccess می‌ده.
        viewModel.pendingInvite?.let { invite ->
            InviteReceivedDialog(
                fromDisplayName = invite.fromDisplayName ?: "یک دوست",
                isJoining = viewModel.isJoiningInvite,
                onAccept = {
                    val mode = invite.mode
                    viewModel.acceptInvite { roomId ->
                        onNavigateToRoom(roomId, mode)
                    }
                },
                onDismiss = { viewModel.dismissInvite() },
            )
        }
    }
}

/** انتخاب سطح سختی ربات‌ها قبل از شروع «بازی سریع با ربات». */
@Composable
private fun BotDifficultyDialog(onDismiss: () -> Unit, onSelect: (String) -> Unit) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(20.dp))
                .background(Dark800)
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = "سطح ربات‌ها رو انتخاب کن",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "بازی بلافاصله در برابر ۳ ربات شروع می‌شه",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(18.dp))

            val options = listOf(
                Triple("EASY", "ضعیف", "برای گرم کردن یا یادگیری بازی"),
                Triple("MEDIUM", "متوسط", "چالش متعادل - پیشنهاد ما"),
                Triple("HARD", "قوی", "ربات‌های حرفه‌ای و بی‌رحم"),
            )

            options.forEach { (value, label, description) ->
                Card(
                    onClick = { onSelect(value) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 14.dp, horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Filled.SmartToy,
                            contentDescription = null,
                            tint = Color(0xFFA78BFA),
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onBackground,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                text = description,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }

            TextButton(onClick = onDismiss) {
                Text(text = "انصراف", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/**
 * دعوت مستقیم یک دوست به room (رویداد سوکت room:invite_received، فاز ۱۱).
 * تا وقتی کاربر قبول/رد نکنه یا دیالوگ رو نبنده، همینجا می‌مونه.
 */
@Composable
private fun InviteReceivedDialog(
    fromDisplayName: String,
    isJoining: Boolean,
    onAccept: () -> Unit,
    onDismiss: () -> Unit,
) {
    androidx.compose.ui.window.Dialog(onDismissRequest = { if (!isJoining) onDismiss() }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(20.dp))
                .background(Dark800)
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.Chat,
                contentDescription = null,
                tint = Blue500,
                modifier = Modifier.size(32.dp),
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = "دعوت به بازی",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "$fromDisplayName تو رو به یک اتاق دعوت کرد",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(20.dp))

            Row(modifier = Modifier.fillMaxWidth()) {
                TextButton(
                    onClick = onDismiss,
                    enabled = !isJoining,
                    modifier = Modifier.weight(1f),
                ) {
                    Text(text = "رد کردن", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Spacer(modifier = Modifier.width(8.dp))
                Card(
                    onClick = onAccept,
                    enabled = !isJoining,
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = Blue500),
                    modifier = Modifier.weight(1f),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isJoining) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = Color.White,
                            )
                        } else {
                            Text(text = "پیوستن", color = Color.White, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

/** لوگوی برند: عنوان «حکم» با یک ردیف نماد خال‌های تزئینی زیرش. */
@Composable
private fun BrandHeader() {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = "حکم",
            style = MaterialTheme.typography.headlineLarge,
            fontSize = 40.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val suits = listOf(
                "♠" to Color(0xFFE2E8F0),
                "♥" to Color(0xFFDC2626),
                "♦" to Color(0xFFDC2626),
                "♣" to Color(0xFFE2E8F0),
            )
            suits.forEach { (symbol, color) ->
                Text(text = symbol, fontSize = 20.sp, color = color, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun UserGreetingCard(
    username: String?,
    isLoading: Boolean,
    rankSummary: RankSummary?,
    wallet: WalletSummary?,
    onNavigateToRank: () -> Unit,
    onNavigateToWallet: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .padding(vertical = 14.dp, horizontal = 16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(
                        Brush.linearGradient(colors = listOf(Blue500, Blue700)),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = username?.take(1)?.uppercase() ?: "؟",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                )
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "خوش اومدی",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (isLoading) {
                    Spacer(modifier = Modifier.height(4.dp))
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                } else {
                    Text(
                        text = username ?: "بازیکن",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                }
            }

            // بج کوچیک لیگ - با تپ روی نام کاربری/بج، مستقیم به صفحه‌ی آمار/رنک می‌ره.
            // rankSummary تا وقتی درخواست تموم نشده null هست؛ در اون حالت فقط یک آیکون خنثی نشون داده می‌شه.
            IconButton(onClick = onNavigateToRank) {
                if (rankSummary != null) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(rankSummary.tier.color.copy(alpha = 0.18f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Filled.EmojiEvents,
                            contentDescription = rankSummary.tier.displayName,
                            tint = rankSummary.tier.color,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                } else {
                    Icon(
                        imageVector = Icons.Filled.EmojiEvents,
                        contentDescription = "رتبه و آمار",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        // چیپ موجودی سکه/الماس (فاز ۱۰) - با تپ مستقیم به کیف‌پول می‌ره. تا وقتی
        // wallet لود نشده (null) اصلاً نشون داده نمی‌شه تا جای خالی/صفر گمراه‌کننده نباشه.
        if (wallet != null) {
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.05f))
                    .clickable(onClick = onNavigateToWallet)
                    .padding(vertical = 8.dp, horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(imageVector = Icons.Filled.MonetizationOn, contentDescription = null, tint = Yellow400, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text(text = "${wallet.coinBalance}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onBackground)
                Spacer(modifier = Modifier.width(12.dp))
                Icon(imageVector = Icons.Filled.Diamond, contentDescription = null, tint = Blue500, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text(text = "${wallet.gemBalance}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onBackground)
                Spacer(modifier = Modifier.weight(1f))
                Text(text = "کیف‌پول", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/** پیوستن به صف matchmaking واقعی CASUAL - سرور خودش با ۳ بازیکن دیگه جفتش می‌کنه. */
@Composable
private fun PlayCasualCard(enabled: Boolean, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.Transparent),
        modifier = Modifier
            .fillMaxWidth()
            .shadow(10.dp, RoundedCornerShape(18.dp), spotColor = Blue700.copy(alpha = 0.6f)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Brush.linearGradient(colors = listOf(Blue500, Blue700)))
                .padding(vertical = 18.dp, horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = Icons.Filled.Groups, contentDescription = null, tint = Color.White)
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "بازی کژوال",
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = "سریع با ۳ بازیکن دیگه جفت شو - بدون تاثیر روی امتیاز",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.85f),
                )
            }
        }
    }
}

/** ساخت یک اتاق خصوصی (PRIVATE) با کد دعوت - برای بازی با دوستان مشخص. */
@Composable
private fun CreatePrivateRoomCard(enabled: Boolean, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 16.dp, horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.08f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = Icons.Filled.Add, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground)
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "ساخت اتاق خصوصی",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = "یه میز جدید بساز و با کد دعوت دوستاتو بیار",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/** پیوستن به صف matchmaking واقعی RANKED - نتیجه‌ی این بازی روی ELO و لیگ فصل جاری اثر می‌ذاره. */
@Composable
private fun PlayRankedCard(enabled: Boolean, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.Transparent),
        modifier = Modifier
            .fillMaxWidth()
            .shadow(10.dp, RoundedCornerShape(18.dp), spotColor = Color(0xFFCD7F32).copy(alpha = 0.6f)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    Brush.linearGradient(colors = listOf(Color(0xFFE0A339), Color(0xFF9C6A1E))),
                )
                .padding(vertical = 18.dp, horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = Icons.Filled.MilitaryTech, contentDescription = null, tint = Color.White)
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "بازی رنک",
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = "امتیاز و لیگ فصل جاریت رو بالا ببر",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.85f),
                )
            }
        }
    }
}

/** دسترسی سریع به صفحه‌ی آمار/رنک از منوی اصلی - خلاصه‌ی لیگ و امتیاز جاری رو هم نشون می‌ده. */
@Composable
private fun RankAccessCard(rankSummary: RankSummary?, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 14.dp, horizontal = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background((rankSummary?.tier?.color ?: Color(0xFFCD7F32)).copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.EmojiEvents,
                    contentDescription = null,
                    tint = rankSummary?.tier?.color ?: Color(0xFFCD7F32),
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "رتبه و آمار من",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = if (rankSummary != null) {
                        "${rankSummary.tier.displayName} · ${rankSummary.eloScore} امتیاز"
                    } else {
                        "دیدن لیگ، امتیاز و لیدربرد"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/** دسترسی سریع به شاپ از منوی اصلی - خرید طرح کارت، تم میز و بقیه‌ی آیتم‌های تزئینی (فاز ۱۰). */
@Composable
private fun ShopAccessCard(onClick: () -> Unit) {
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 14.dp, horizontal = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Blue500.copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = Icons.Filled.ShoppingBag, contentDescription = null, tint = Blue500, modifier = Modifier.size(20.dp))
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "شاپ",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = "طرح کارت، تم میز، قاب آواتار و بیشتر",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/** دسترسی سریع به دوستان، کلن و پیام‌های خصوصی - سه دکمه‌ی کوچیک کنار هم. */
@Composable
private fun SocialAccessRow(
    onNavigateToFriends: () -> Unit,
    onNavigateToClan: () -> Unit,
    onNavigateToMessages: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        SocialAccessButton(
            icon = Icons.Filled.Groups,
            label = "دوستان",
            modifier = Modifier.weight(1f),
            onClick = onNavigateToFriends,
        )
        SocialAccessButton(
            icon = Icons.Filled.MilitaryTech,
            label = "کلن",
            modifier = Modifier.weight(1f),
            onClick = onNavigateToClan,
        )
        SocialAccessButton(
            icon = Icons.AutoMirrored.Filled.Chat,
            label = "پیام‌ها",
            modifier = Modifier.weight(1f),
            onClick = onNavigateToMessages,
        )
    }
}

@Composable
private fun SocialAccessButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(imageVector = icon, contentDescription = label, tint = Blue500, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.height(4.dp))
            Text(text = label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onBackground)
        }
    }
}


@Composable
private fun PlayWithBotsCard(enabled: Boolean, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.Transparent),
        modifier = Modifier
            .fillMaxWidth()
            .shadow(6.dp, RoundedCornerShape(18.dp), spotColor = Color(0xFF5B21B6).copy(alpha = 0.5f)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Brush.linearGradient(colors = listOf(Color(0xFF7C3AED), Color(0xFF5B21B6))))
                .padding(vertical = 16.dp, horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = Icons.Filled.SmartToy, contentDescription = null, tint = Color.White)
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "بازی سریع با ربات",
                    style = MaterialTheme.typography.titleMedium,
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = "همین حالا در برابر ۳ ربات بازی کن",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.85f),
                )
            }
        }
    }
}

@Composable
private fun OrDivider() {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .weight(1f)
                .height(1.dp)
                .background(Color.White.copy(alpha = 0.12f)),
        )
        Text(
            text = "یا",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 12.dp),
        )
        Box(
            modifier = Modifier
                .weight(1f)
                .height(1.dp)
                .background(Color.White.copy(alpha = 0.12f)),
        )
    }
}

@Composable
private fun JoinRoomCard(
    inviteCode: String,
    onInviteCodeChange: (String) -> Unit,
    enabled: Boolean,
    onJoin: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .padding(16.dp),
    ) {
        Text(
            text = "پیوستن با کد دعوت",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(modifier = Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = inviteCode,
                onValueChange = onInviteCodeChange,
                placeholder = { Text("ABCDEF") },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    unfocusedBorderColor = Color.White.copy(alpha = 0.18f),
                ),
                modifier = Modifier.weight(1f),
            )
            Spacer(modifier = Modifier.width(10.dp))
            Card(
                onClick = onJoin,
                enabled = enabled && inviteCode.length >= 4,
                shape = RoundedCornerShape(12.dp),
                colors = CardDefaults.cardColors(
                    containerColor = if (inviteCode.length >= 4) Green500 else Color.White.copy(alpha = 0.08f),
                ),
            ) {
                Box(modifier = Modifier.padding(14.dp)) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.Login,
                        contentDescription = "پیوستن",
                        tint = if (inviteCode.length >= 4) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun ErrorBanner(message: String, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.error.copy(alpha = 0.16f))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = Icons.Filled.ErrorOutline,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(18.dp),
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = message,
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodySmall,
            textAlign = TextAlign.Start,
        )
    }
}