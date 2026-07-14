package com.hokm.platform.ui.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.viewmodel.compose.viewModel

/** چت کلن - همه‌ی اعضای آنلاین همون کلن پیام‌ها رو real-time می‌بینن. */
@Composable
fun ClanChatScreen(
    clanId: String,
    clanName: String,
    onBack: () -> Unit,
    viewModel: ClanChatViewModel = viewModel(),
) {
    LaunchedEffect(clanId) {
        viewModel.start(clanId)
    }

    ChatConversationScaffold(
        title = "چت $clanName",
        messages = viewModel.messages,
        isLoading = viewModel.isLoading,
        isSending = viewModel.isSending,
        errorMessage = viewModel.errorMessage,
        emptyStateText = "هنوز پیامی تو چت کلن نیست - اولین پیام رو بفرست",
        onBack = onBack,
        onSend = viewModel::sendMessage,
    )
}