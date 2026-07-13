package com.hokm.platform.ui.matchmaking

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.QueueType
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Blue700
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900

/**
 * صفحه‌ی جست‌وجوی matchmaking برای CASUAL و RANKED. به‌محض ورود، خودکار وارد
 * صف مربوطه می‌شه؛ وقتی سرور یک گروه ۴نفره تشکیل داد (matchmaking:match_found)
 * onMatchFound با roomId واقعی صدا زده می‌شه - همون‌جا سرور خودش بازی رو هم
 * شروع می‌کنه، پس مقصد باید مستقیم به یک لودینگ کوتاه بره نه یک اتاق انتظار
 * با کد دعوت (نگاه کن به notifyMatchFormed سمت سرور و RoomScreen mode="MATCHMAKING").
 */
@Composable
fun MatchmakingScreen(
    queueType: QueueType,
    onMatchFound: (String) -> Unit,
    onCancel: () -> Unit,
    viewModel: MatchmakingViewModel = viewModel(),
) {
    val uiState by viewModel.uiState.collectAsState()

    LaunchedEffect(queueType) {
        viewModel.joinQueue(queueType)
    }

    LaunchedEffect(uiState) {
        val state = uiState
        if (state is MatchmakingUiState.MatchFound) {
            onMatchFound(state.roomId)
        }
    }

    // اگه کاربر با دکمه‌ی برگشت سیستم از این صفحه خارج بشه (نه فقط با دکمه‌ی
    // «انصراف» داخل خودمون)، باید همچنان از صف خارج بشیم - وگرنه جای خالی‌اش
    // تو صف می‌مونه و سرور منتظر یک سوکتی می‌مونه که دیگه این صفحه رو نمی‌بینه.
    DisposableEffect(Unit) {
        onDispose {
            if (viewModel.uiState.value is MatchmakingUiState.Searching) {
                viewModel.cancelSearch()
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        when (val state = uiState) {
            is MatchmakingUiState.Error -> {
                ErrorState(
                    message = state.message,
                    onRetry = { viewModel.joinQueue(queueType) },
                    onBack = onCancel,
                )
            }
            is MatchmakingUiState.MatchFound -> {
                // یک لحظه‌ی گذار کوتاه؛ onMatchFound بالا در LaunchedEffect صدا زده
                // می‌شه و ناوبری واقعی رو انجام می‌ده.
                SearchingState(queueType = queueType, status = null, onCancel = onCancel, foundMatch = true)
            }
            else -> {
                val status = (state as? MatchmakingUiState.Searching)?.status
                SearchingState(queueType = queueType, status = status, onCancel = onCancel, foundMatch = false)
            }
        }
    }
}

@Composable
private fun SearchingState(
    queueType: QueueType,
    status: com.hokm.platform.domain.QueueStatus?,
    onCancel: () -> Unit,
    foundMatch: Boolean,
) {
    val accentColors = if (queueType == QueueType.RANKED) {
        listOf(Color(0xFFF59E0B), Color(0xFFB45309))
    } else {
        listOf(Blue500, Blue700)
    }

    val pulse = rememberInfiniteTransition(label = "matchmakingPulse")
    val pulseScale by pulse.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(tween(1100, easing = LinearEasing), RepeatMode.Reverse),
        label = "matchmakingPulseScale",
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size((88 * pulseScale).dp)
                .clip(CircleShape)
                .background(Brush.linearGradient(colors = accentColors)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = if (queueType == QueueType.RANKED) Icons.Filled.EmojiEvents else Icons.Filled.Groups,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(38.dp),
            )
        }

        Spacer(modifier = Modifier.height(28.dp))

        Text(
            text = if (foundMatch) "بازیکنان پیدا شدن!" else "در حال جست‌وجوی بازیکنان...",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )

        Spacer(modifier = Modifier.height(6.dp))

        Text(
            text = if (foundMatch) {
                "چند لحظه دیگه بازی شروع می‌شه"
            } else {
                "صف ${queueType.displayName} · منتظر تکمیل ۴ نفر"
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )

        Spacer(modifier = Modifier.height(28.dp))

        if (!foundMatch) {
            QueueStatusCard(status = status, queueType = queueType)
            Spacer(modifier = Modifier.height(32.dp))
            TextButton(onClick = onCancel) {
                Text(text = "لغو جست‌وجو", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun QueueStatusCard(status: com.hokm.platform.domain.QueueStatus?, queueType: QueueType) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 18.dp, horizontal = 20.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            StatItem(
                label = "مدت انتظار",
                value = formatWaitSeconds(status?.waitSeconds ?: 0),
            )
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .height(36.dp)
                    .background(Color.White.copy(alpha = 0.1f)),
            )
            StatItem(
                label = if (queueType == QueueType.RANKED) "نفرات صف" else "موقعیت شما",
                value = if (queueType == QueueType.RANKED) {
                    status?.totalQueued?.toString() ?: "…"
                } else {
                    status?.position?.let { "$it" } ?: "…"
                },
            )
        }
    }
}

@Composable
private fun StatItem(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = value,
            style = MaterialTheme.typography.headlineSmall,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

private fun formatWaitSeconds(seconds: Int): String {
    val m = seconds / 60
    val s = seconds % 60
    return if (m > 0) "${m}:${s.toString().padStart(2, '0')}" else "$s ثانیه"
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit, onBack: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(
            imageVector = Icons.Filled.ErrorOutline,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(48.dp),
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.height(24.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TextButton(onClick = onBack) {
                Text(text = "بازگشت")
            }
            TextButton(onClick = onRetry) {
                Text(text = "تلاش دوباره", color = Blue500)
            }
        }
    }
}
