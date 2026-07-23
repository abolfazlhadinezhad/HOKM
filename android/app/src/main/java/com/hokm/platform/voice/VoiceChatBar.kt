package com.hokm.platform.voice

import android.Manifest
import android.content.pm.PackageManager
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.VoiceChatUiState
import com.hokm.platform.domain.VoiceParticipant
import com.hokm.platform.domain.VoiceWindowReason
import com.hokm.platform.ui.theme.Dark700
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Green400
import com.hokm.platform.ui.theme.Light200
import com.hokm.platform.ui.theme.Light300
import com.hokm.platform.ui.theme.Red400
import kotlinx.coroutines.delay

/**
 * نوار ویس‌چت - فاز ۱۲. فقط وقتی uiState.windowOpen باشه چیزی نمایش می‌ده
 * (AnimatedVisibility با ورودی/خروج نرم) - در غیر این‌صورت کاملاً غایبه، چون
 * سرور خودش تعیین می‌کنه ویس کِی مجازه (نگاه کن به VOICE_WINDOW_CLOSED سمت سرور).
 *
 * قابل استفاده در دو جا:
 *   - RoomScreen: اتاق‌انتظار روم PRIVATE (reason = LOBBY)
 *   - GameScreen: بین دو دور / پایان بازی (reason = BETWEEN_ROUNDS / MATCH_OVER)
 *
 * خودش یک VoiceChatViewModel می‌گیره (پیش‌فرض viewModel()) - چون این ViewModel
 * فقط wrapper نازکی روی SocketManager/VoiceChatManager (هر دو singleton سطح
 * اپ) است، هر screen می‌تونه نمونه‌ی خودش رو بسازه بدون تضاد state.
 */
@Composable
fun VoiceChatBar(
    modifier: Modifier = Modifier,
    viewModel: VoiceChatViewModel = viewModel(),
) {
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) viewModel.joinVoice()
    }

    fun requestJoin() {
        val hasPermission = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED

        if (hasPermission) {
            viewModel.joinVoice()
        } else {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    AnimatedVisibility(
        visible = uiState.windowOpen,
        enter = fadeIn() + slideInVertically(initialOffsetY = { -it }),
        exit = fadeOut() + slideOutVertically(targetOffsetY = { -it }),
        modifier = modifier,
    ) {
        VoiceChatBarContent(
            uiState = uiState,
            onMicClick = {
                if (uiState.isJoined) viewModel.leaveVoice() else requestJoin()
            },
            onMuteClick = viewModel::toggleMute,
        )
    }
}

@Composable
private fun VoiceChatBarContent(
    uiState: VoiceChatUiState,
    onMicClick: () -> Unit,
    onMuteClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(Dark800)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        VoiceMicButton(
            isJoined = uiState.isJoined,
            isConnecting = uiState.isConnecting,
            isMuted = uiState.isSelfMuted,
            onMicClick = onMicClick,
            onMuteClick = onMuteClick,
        )

        Spacer(modifier = Modifier.width(10.dp))

        Column {
            Text(
                text = voiceWindowLabel(uiState.windowReason),
                color = Light200,
                fontWeight = FontWeight.Medium,
                style = MaterialTheme.typography.bodyMedium,
            )
            if (uiState.windowDurationMs != null) {
                VoiceCountdownText(durationMs = uiState.windowDurationMs)
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        VoiceParticipantAvatars(participants = uiState.participants)
    }
}

@Composable
private fun VoiceMicButton(
    isJoined: Boolean,
    isConnecting: Boolean,
    isMuted: Boolean,
    onMicClick: () -> Unit,
    onMuteClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(if (isJoined && !isMuted) Green400.copy(alpha = 0.15f) else Dark700),
        contentAlignment = Alignment.Center,
    ) {
        when {
            isConnecting -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
            else -> IconButton(
                onClick = {
                    // اگه از قبل عضو ویسیم، خودِ دکمه‌ی میکروفون میوت/آنمیوت
                    // می‌کنه (نه خروج از کانال) - برای خروج کامل، دکمه‌ی جدا
                    // (long-press یا آیکون کنارش) لازمه، ولی برای سادگی فاز
                    // اول همین رفتار (tap = میوت/آنمیوت وقتی داخلیم، tap =
                    // join وقتی بیرونیم) کافیه.
                    if (isJoined) onMuteClick() else onMicClick()
                },
            ) {
                Icon(
                    imageVector = if (isJoined && isMuted) Icons.Filled.MicOff else Icons.Filled.Mic,
                    contentDescription = if (isJoined) "میوت/آنمیوت میکروفون" else "پیوستن به ویس‌چت",
                    tint = if (isJoined && !isMuted) Green400 else Light300,
                )
            }
        }
    }
}

@Composable
private fun VoiceParticipantAvatars(participants: List<VoiceParticipant>) {
    if (participants.isEmpty()) return

    Row(horizontalArrangement = Arrangement.spacedBy((-8).dp)) {
        participants.take(4).forEach { participant ->
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(Dark700)
                    .border(
                        width = 2.dp,
                        color = if (participant.speaking) Green400 else Color.Transparent,
                        shape = CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                if (participant.muted) {
                    Icon(
                        imageVector = Icons.Filled.MicOff,
                        contentDescription = null,
                        tint = Red400,
                        modifier = Modifier.size(14.dp),
                    )
                } else {
                    Text(
                        text = "${participant.seat + 1}",
                        color = Light200,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
        }
    }
}

/** شمارش‌معکوس تقریبی محلی - فقط برای UI؛ منبع حقیقت واقعی voice:window_closed سرور است. */
@Composable
private fun VoiceCountdownText(durationMs: Long) {
    var remainingMs by remember(durationMs) { mutableStateOf(durationMs) }

    LaunchedEffect(durationMs) {
        remainingMs = durationMs
        val tickMs = 200L
        while (remainingMs > 0) {
            delay(tickMs)
            remainingMs = (remainingMs - tickMs).coerceAtLeast(0)
        }
    }

    val seconds = (remainingMs / 1000).toInt() + 1
    Text(
        text = "$seconds ثانیه باقی‌مانده",
        color = Light300,
        style = MaterialTheme.typography.labelSmall,
    )
}

private fun voiceWindowLabel(reason: VoiceWindowReason?): String = when (reason) {
    VoiceWindowReason.LOBBY -> "ویس‌چت اتاق‌انتظار"
    VoiceWindowReason.BETWEEN_ROUNDS -> "ویس‌چت بین دو دست"
    VoiceWindowReason.MATCH_OVER -> "ویس‌چت پایان بازی"
    null -> "ویس‌چت"
}
