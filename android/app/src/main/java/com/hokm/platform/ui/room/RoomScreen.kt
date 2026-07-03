package com.hokm.platform.ui.room

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel

@Composable
fun RoomScreen(
    roomId: String,
    onGameStarted: (String) -> Unit,
    onLeaveRoom: () -> Unit,
    viewModel: RoomViewModel = viewModel(),
) {
    val roomState by viewModel.roomState.collectAsState()
    val clipboardManager = LocalClipboardManager.current

    LaunchedEffect(roomId) {
        viewModel.joinRoom(roomId)
    }

    LaunchedEffect(roomState) {
        if (roomState?.gameStarted == true) {
            onGameStarted(roomId)
        }
    }

    DisposableEffect(Unit) {
        onDispose { viewModel.leaveRoom() }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "اتاق بازی",
            style = MaterialTheme.typography.headlineMedium,
        )

        Spacer(modifier = Modifier.height(16.dp))

        // Invite code display
        roomState?.inviteCode?.let { code ->
            Text(
                text = "کد دعوت",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = code,
                    style = MaterialTheme.typography.headlineLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
                Spacer(modifier = Modifier.width(8.dp))
                OutlinedButton(
                    onClick = {
                        clipboardManager.setText(AnnotatedString(code))
                    },
                ) {
                    Text("کپی")
                }
            }
        }

        Spacer(modifier = Modifier.height(32.dp))

        // Seats display
        Text(
            text = "بازیکنان (${roomState?.playerCount ?: 0}/4)",
            style = MaterialTheme.typography.titleLarge,
        )

        Spacer(modifier = Modifier.height(16.dp))

        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            for (seat in 0 until 4) {
                val seatInfo = roomState?.seats?.getOrNull(seat)
                SeatRow(
                    seatNumber = seat,
                    playerName = seatInfo?.username,
                    isYou = seatInfo?.isYou == true,
                    isHost = seat == 0,
                )
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        // Action buttons
        if (viewModel.isLoading) {
            CircularProgressIndicator()
        } else {
            val isHost = roomState?.yourSeat == 0
            val allPlayersReady = roomState?.playerCount == 4

            if (isHost) {
                Button(
                    onClick = { viewModel.startGame() },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = allPlayersReady,
                ) {
                    Text("شروع بازی")
                }
            } else {
                Text(
                    text = "منتظر شروع بازی توسط میزبان...",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedButton(
            onClick = {
                viewModel.leaveRoom()
                onLeaveRoom()
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = MaterialTheme.colorScheme.error,
            ),
        ) {
            Text("ترک اتاق")
        }

        viewModel.errorMessage?.let { error ->
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = error,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
private fun SeatRow(
    seatNumber: Int,
    playerName: String?,
    isYou: Boolean,
    isHost: Boolean,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .border(2.dp, MaterialTheme.colorScheme.primary, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "${seatNumber + 1}",
                style = MaterialTheme.typography.labelLarge,
            )
        }

        Spacer(modifier = Modifier.width(12.dp))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = playerName ?: "خالی",
                style = MaterialTheme.typography.bodyLarge,
                color = if (playerName != null) {
                    MaterialTheme.colorScheme.onSurface
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
            )
            if (isHost) {
                Text(
                    text = "میزبان",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }

        if (isYou) {
            Text(
                text = "(شما)",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.primary,
            )
        }
    }
}
