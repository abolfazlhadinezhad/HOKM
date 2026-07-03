package com.hokm.platform.ui.menu

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel

@Composable
fun MenuScreen(
    onNavigateToRoom: (String) -> Unit,
    onLogout: () -> Unit,
    viewModel: MenuViewModel = viewModel(),
) {
    var inviteCode by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        viewModel.loadUser()
    }

    LaunchedEffect(viewModel.sessionExpired) {
        if (viewModel.sessionExpired) {
            onLogout()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        viewModel.user?.let { user ->
            Text(
                text = "سلام ${user.username}",
                style = MaterialTheme.typography.headlineMedium,
            )
        } ?: run {
            if (viewModel.isLoading) {
                CircularProgressIndicator()
            }
        }

        Spacer(modifier = Modifier.height(48.dp))

        Button(
            onClick = {
                viewModel.createRoom { roomId ->
                    onNavigateToRoom(roomId)
                }
            },
            modifier = Modifier.fillMaxWidth(),
            enabled = !viewModel.isLoading,
        ) {
            Text("ساخت اتاق جدید")
        }

        Spacer(modifier = Modifier.height(16.dp))

        OutlinedTextField(
            value = inviteCode,
            onValueChange = { inviteCode = it.uppercase() },
            label = { Text("کد دعوت") },
            placeholder = { Text("ABCDEF") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(modifier = Modifier.height(8.dp))

        Button(
            onClick = {
                viewModel.joinRoom(inviteCode) { roomId ->
                    onNavigateToRoom(roomId)
                }
            },
            modifier = Modifier.fillMaxWidth(),
            enabled = inviteCode.length >= 4 && !viewModel.isLoading,
        ) {
            Text("پیوستن به اتاق")
        }

        viewModel.errorMessage?.let { error ->
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = error,
                color = MaterialTheme.colorScheme.error,
            )
        }

        Spacer(modifier = Modifier.height(32.dp))

        TextButton(onClick = { viewModel.logout(onLogout) }) {
            Text("خروج")
        }
    }
}
