package com.hokm.platform.ui.friends

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PersonOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.Friend
import com.hokm.platform.domain.FriendRequestDirection
import com.hokm.platform.domain.FriendRequestInfo
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green500
import com.hokm.platform.ui.theme.Red400

/**
 * صفحه‌ی مدیریت دوستان - لیست دوستان + درخواست‌های دریافتی/ارسالی، به‌علاوه‌ی
 * فرم ارسال درخواست دوستی جدید با userId. onOpenDirectChat اختیاریه چون بعضی
 * جاها (مثلاً از داخل روم) ممکنه این صفحه بدون قابلیت باز کردن چت نشون داده بشه.
 */
@Composable
fun FriendsScreen(
    onBack: () -> Unit,
    onOpenDirectChat: (userId: String, displayName: String) -> Unit,
    viewModel: FriendsViewModel = viewModel(),
) {
    LaunchedEffect(Unit) {
        viewModel.loadInitial()
    }

    var showAddFriend by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            FriendsScreenHeader(
                onBack = onBack,
                onAddFriend = {
                    showAddFriend = !showAddFriend
                    if (!showAddFriend) viewModel.clearSearch()
                },
            )

            AnimatedVisibility(visible = showAddFriend) {
                Column {
                    AddFriendSearchRow(
                        value = viewModel.searchQuery,
                        onValueChange = viewModel::updateSearchQuery,
                        isSearching = viewModel.isSearching,
                        onSearch = viewModel::searchUsers,
                    )
                    if (viewModel.searchQuery.isNotBlank()) {
                        SearchResultsList(
                            results = viewModel.searchResults,
                            isSearching = viewModel.isSearching,
                            pendingId = viewModel.pendingId,
                            onSend = { viewModel.sendFriendRequest(it.userId) },
                            onAccept = { it.incomingRequestId?.let(viewModel::acceptRequest) },
                        )
                    }
                }
            }

            FriendsTabRow(
                selectedTab = viewModel.selectedTab,
                incomingCount = viewModel.incomingRequests.size,
                onSelect = viewModel::selectTab,
            )

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                when (viewModel.selectedTab) {
                    FriendsTab.FRIENDS -> {
                        if (viewModel.isLoading && viewModel.friends.isEmpty()) {
                            item { LoadingRow() }
                        } else if (viewModel.friends.isEmpty()) {
                            item { EmptyStateMessage(text = "هنوز دوستی اضافه نکردی") }
                        } else {
                            items(viewModel.friends, key = { it.userId }) { friend ->
                                FriendRow(
                                    friend = friend,
                                    isPending = viewModel.pendingId == friend.userId,
                                    onChat = { onOpenDirectChat(friend.userId, friend.displayName) },
                                    onRemove = { viewModel.removeFriend(friend.userId) },
                                    onBlock = { viewModel.blockUser(friend.userId) },
                                )
                            }
                        }
                    }

                    FriendsTab.REQUESTS -> {
                        if (viewModel.incomingRequests.isNotEmpty()) {
                            item {
                                SectionLabel(text = "درخواست‌های دریافتی")
                            }
                            items(viewModel.incomingRequests, key = { it.requestId }) { request ->
                                IncomingRequestRow(
                                    request = request,
                                    isPending = viewModel.pendingId == request.requestId,
                                    onAccept = { viewModel.acceptRequest(request.requestId) },
                                    onDecline = { viewModel.declineRequest(request.requestId) },
                                )
                            }
                        }

                        if (viewModel.outgoingRequests.isNotEmpty()) {
                            item {
                                SectionLabel(text = "درخواست‌های ارسالی")
                            }
                            items(viewModel.outgoingRequests, key = { it.requestId }) { request ->
                                OutgoingRequestRow(
                                    request = request,
                                    isPending = viewModel.pendingId == request.requestId,
                                    onCancel = { viewModel.cancelRequest(request.requestId) },
                                )
                            }
                        }

                        if (viewModel.incomingRequests.isEmpty() && viewModel.outgoingRequests.isEmpty()) {
                            item {
                                if (viewModel.isLoading) LoadingRow() else EmptyStateMessage(text = "درخواست دوستی‌ای در جریان نیست")
                            }
                        }
                    }
                }

                viewModel.errorMessage?.let { message ->
                    item { ErrorBanner(message = message) }
                }
                viewModel.successMessage?.let { message ->
                    item { SuccessBanner(message = message) }
                }

                item { Spacer(modifier = Modifier.height(8.dp)) }
            }
        }
    }

    // پیام‌های موفقیت/خطا بعد از چند ثانیه خودکار پاک بشن
    LaunchedEffect(viewModel.errorMessage, viewModel.successMessage) {
        if (viewModel.errorMessage != null || viewModel.successMessage != null) {
            kotlinx.coroutines.delay(3000)
            viewModel.dismissMessages()
        }
    }
}

@Composable
private fun FriendsScreenHeader(onBack: () -> Unit, onAddFriend: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onBack) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = "بازگشت",
                tint = MaterialTheme.colorScheme.onBackground,
            )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
            text = "دوستان",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onAddFriend) {
            Icon(
                imageVector = Icons.Filled.PersonAdd,
                contentDescription = "افزودن دوست",
                tint = Blue500,
            )
        }
    }
}

@Composable
private fun AddFriendSearchRow(
    value: String,
    onValueChange: (String) -> Unit,
    isSearching: Boolean,
    onSearch: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.weight(1f),
            placeholder = { Text("نام کاربری دوستت رو جست‌وجو کن (مثلاً player_244140)") },
            singleLine = true,
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                imeAction = androidx.compose.ui.text.input.ImeAction.Search,
            ),
            keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { onSearch() }),
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = MaterialTheme.colorScheme.onBackground,
                unfocusedTextColor = MaterialTheme.colorScheme.onBackground,
            ),
        )
        Spacer(modifier = Modifier.width(8.dp))
        TextButton(onClick = onSearch, enabled = value.isNotBlank() && !isSearching) {
            if (isSearching) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
            } else {
                Text("جست‌وجو")
            }
        }
    }
}

@Composable
private fun SearchResultsList(
    results: List<com.hokm.platform.domain.UserSearchResult>,
    isSearching: Boolean,
    pendingId: String?,
    onSend: (com.hokm.platform.domain.UserSearchResult) -> Unit,
    onAccept: (com.hokm.platform.domain.UserSearchResult) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (!isSearching && results.isEmpty()) {
            Text(
                text = "کاربری با این نام پیدا نشد",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 8.dp),
            )
        } else {
            results.forEach { user ->
                SearchResultRow(
                    user = user,
                    isPending = pendingId == user.userId,
                    onSend = { onSend(user) },
                    onAccept = { onAccept(user) },
                )
            }
        }
    }
}

@Composable
private fun SearchResultRow(
    user: com.hokm.platform.domain.UserSearchResult,
    isPending: Boolean,
    onSend: () -> Unit,
    onAccept: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(vertical = 10.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarBubble(letter = user.displayName.take(1))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = user.displayName,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "@${user.username}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (isPending) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        } else {
            when (user.relationship) {
                com.hokm.platform.domain.RelationshipStatus.FRIENDS -> Text(
                    text = "دوست هستید",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                com.hokm.platform.domain.RelationshipStatus.REQUEST_SENT -> Text(
                    text = "در انتظار پاسخ",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                com.hokm.platform.domain.RelationshipStatus.REQUEST_RECEIVED -> TextButton(onClick = onAccept) {
                    Text("قبول درخواست", color = Green500)
                }
                com.hokm.platform.domain.RelationshipStatus.NONE -> IconButton(onClick = onSend) {
                    Icon(imageVector = Icons.Filled.PersonAdd, contentDescription = "افزودن دوست", tint = Blue500)
                }
            }
        }
    }
}

@Composable
private fun FriendsTabRow(selectedTab: FriendsTab, incomingCount: Int, onSelect: (FriendsTab) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 8.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(4.dp),
    ) {
        TabChip(
            text = "دوستان",
            selected = selectedTab == FriendsTab.FRIENDS,
            modifier = Modifier.weight(1f),
            onClick = { onSelect(FriendsTab.FRIENDS) },
        )
        TabChip(
            text = if (incomingCount > 0) "درخواست‌ها ($incomingCount)" else "درخواست‌ها",
            selected = selectedTab == FriendsTab.REQUESTS,
            modifier = Modifier.weight(1f),
            onClick = { onSelect(FriendsTab.REQUESTS) },
        )
    }
}

@Composable
private fun TabChip(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) Blue500 else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

@Composable
private fun FriendRow(
    friend: Friend,
    isPending: Boolean,
    onChat: () -> Unit,
    onRemove: () -> Unit,
    onBlock: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(vertical = 10.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarBubble(letter = friend.displayName.take(1))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = friend.displayName,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "@${friend.username}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (isPending) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        } else {
            IconButton(onClick = onChat) {
                Icon(imageVector = Icons.AutoMirrored.Filled.Chat, contentDescription = "چت", tint = Blue500)
            }
            IconButton(onClick = onRemove) {
                Icon(imageVector = Icons.Filled.Delete, contentDescription = "حذف دوست", tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(onClick = onBlock) {
                Icon(imageVector = Icons.Filled.Block, contentDescription = "بلاک", tint = Red400)
            }
        }
    }
}

@Composable
private fun IncomingRequestRow(
    request: FriendRequestInfo,
    isPending: Boolean,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(vertical = 10.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarBubble(letter = request.displayName.take(1))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = request.displayName,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "می‌خواد باهات دوست بشه",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (isPending) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        } else {
            IconButton(onClick = onAccept) {
                Icon(imageVector = Icons.Filled.Check, contentDescription = "قبول", tint = Green500)
            }
            IconButton(onClick = onDecline) {
                Icon(imageVector = Icons.Filled.Close, contentDescription = "رد", tint = Red400)
            }
        }
    }
}

@Composable
private fun OutgoingRequestRow(request: FriendRequestInfo, isPending: Boolean, onCancel: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(vertical = 10.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarBubble(letter = request.displayName.take(1))
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = request.displayName,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "در انتظار پاسخ",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (isPending) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        } else {
            IconButton(onClick = onCancel) {
                Icon(imageVector = Icons.Filled.PersonOff, contentDescription = "لغو درخواست", tint = Red400)
            }
        }
    }
}

@Composable
private fun AvatarBubble(letter: String) {
    Box(
        modifier = Modifier
            .size(42.dp)
            .clip(CircleShape)
            .background(Brush.linearGradient(colors = listOf(Blue500, Dark800))),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = letter.uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 4.dp, bottom = 2.dp),
    )
}

@Composable
private fun LoadingRow() {
    Box(modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = Blue500)
    }
}

@Composable
private fun EmptyStateMessage(text: String) {
    Box(modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun ErrorBanner(message: String) {
    Row(
        modifier = Modifier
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
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.error,
        )
    }
}

@Composable
private fun SuccessBanner(message: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(Green500.copy(alpha = 0.16f))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(imageVector = Icons.Filled.Check, contentDescription = null, tint = Green500, modifier = Modifier.size(18.dp))
        Spacer(modifier = Modifier.width(8.dp))
        Text(text = message, style = MaterialTheme.typography.bodyMedium, color = Green500)
    }
}