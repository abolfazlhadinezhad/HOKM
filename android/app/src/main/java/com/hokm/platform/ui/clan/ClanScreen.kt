package com.hokm.platform.ui.clan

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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.MilitaryTech
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PersonRemove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.ClanDetails
import com.hokm.platform.domain.ClanMemberInfo
import com.hokm.platform.domain.ClanRole
import com.hokm.platform.domain.ClanSummary
import com.hokm.platform.domain.ClanWeeklyLeaderboard
import com.hokm.platform.domain.MyClan
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green500
import com.hokm.platform.ui.theme.Red400
import com.hokm.platform.ui.theme.Yellow400

/**
 * صفحه‌ی کلن. اگه کاربر عضو هیچ کلنی نباشه، جست‌وجو/ساخت کلن نشون داده می‌شه؛
 * اگه عضو باشه، جزئیات همون کلن (اعضا + امتیاز هفتگی + مدیریت‌های رهبر).
 */
@Composable
fun ClanScreen(
    onBack: () -> Unit,
    onOpenClanChat: (clanId: String, clanName: String) -> Unit,
    viewModel: ClanViewModel = viewModel(),
) {
    LaunchedEffect(Unit) {
        viewModel.loadInitial()
    }

    LaunchedEffect(viewModel.errorMessage, viewModel.successMessage) {
        if (viewModel.errorMessage != null || viewModel.successMessage != null) {
            kotlinx.coroutines.delay(3000)
            viewModel.dismissMessages()
        }
    }

    var showCreateDialog by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            ClanScreenHeader(onBack = onBack)

            if (viewModel.isLoading && !viewModel.hasLoadedMyClan) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = Blue500)
                }
            } else {
                val clan = viewModel.myClan
                if (clan != null) {
                    MyClanContent(
                        clan = clan,
                        details = viewModel.clanDetails,
                        myUserId = viewModel.myUserId,
                        isLeader = viewModel.isLeader,
                        canManageMembers = viewModel.canManageMembers,
                        pendingTargetId = viewModel.pendingTargetId,
                        weeklyLeaderboard = viewModel.weeklyLeaderboard,
                        onOpenClanChat = { onOpenClanChat(clan.id, clan.name) },
                        onLeave = viewModel::leaveClan,
                        onKick = viewModel::kickMember,
                        onPromote = viewModel::promoteToDeputy,
                        onDemote = viewModel::demoteToMember,
                        onTransfer = viewModel::transferLeadership,
                        errorMessage = viewModel.errorMessage,
                        successMessage = viewModel.successMessage,
                    )
                } else {
                    NoClanContent(
                        searchQuery = viewModel.searchQuery,
                        onSearchQueryChange = viewModel::updateSearchQuery,
                        onSearch = viewModel::searchClans,
                        isSearching = viewModel.isSearching,
                        results = viewModel.searchResults,
                        pendingClanId = viewModel.pendingTargetId,
                        onJoin = viewModel::joinClan,
                        onCreateClick = { showCreateDialog = true },
                        weeklyLeaderboard = viewModel.weeklyLeaderboard,
                        errorMessage = viewModel.errorMessage,
                        successMessage = viewModel.successMessage,
                    )
                }
            }
        }

        if (showCreateDialog) {
            CreateClanDialog(
                isLoading = viewModel.isLoading,
                onDismiss = { showCreateDialog = false },
                onCreate = { name, tag, description ->
                    viewModel.createClan(name, tag, description)
                    showCreateDialog = false
                },
            )
        }
    }
}

@Composable
private fun ClanScreenHeader(onBack: () -> Unit) {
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
            text = "کلن",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
    }
}

// ============================================================================
// حالت: عضو هیچ کلنی نیست
// ============================================================================

@Composable
private fun NoClanContent(
    searchQuery: String,
    onSearchQueryChange: (String) -> Unit,
    onSearch: () -> Unit,
    isSearching: Boolean,
    results: List<ClanSummary>,
    pendingClanId: String?,
    onJoin: (String) -> Unit,
    onCreateClick: () -> Unit,
    weeklyLeaderboard: ClanWeeklyLeaderboard?,
    errorMessage: String?,
    successMessage: String?,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Card(
                onClick = onCreateClick,
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = Color.Transparent),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Brush.linearGradient(colors = listOf(Blue500, Color(0xFF1D4ED8))))
                        .padding(vertical = 16.dp, horizontal = 18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(imageVector = Icons.Filled.Add, contentDescription = null, tint = Color.White)
                    Spacer(modifier = Modifier.width(12.dp))
                    Column {
                        Text("ساخت کلن جدید", color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                        Text("رهبر یک کلن جدید بشو", color = Color.White.copy(alpha = 0.85f), style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }

        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = onSearchQueryChange,
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("جست‌وجوی نام یا مخفف کلن") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = MaterialTheme.colorScheme.onBackground,
                        unfocusedTextColor = MaterialTheme.colorScheme.onBackground,
                    ),
                )
                Spacer(modifier = Modifier.width(8.dp))
                IconButton(onClick = onSearch) {
                    if (isSearching) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    } else {
                        Icon(imageVector = Icons.Filled.Search, contentDescription = "جست‌وجو", tint = Blue500)
                    }
                }
            }
        }

        if (results.isEmpty() && !isSearching) {
            item {
                Box(modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp), contentAlignment = Alignment.Center) {
                    Text(
                        text = "برای دیدن کلن‌ها جست‌وجو کن، یا خودت یکی بساز",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        } else {
            items(results, key = { it.id }) { clan ->
                ClanSearchRow(
                    clan = clan,
                    isPending = pendingClanId == clan.id,
                    onJoin = { onJoin(clan.id) },
                )
            }
        }

        errorMessage?.let { item { ErrorBanner(message = it) } }
        successMessage?.let { item { SuccessBanner(message = it) } }

        if (weeklyLeaderboard != null && weeklyLeaderboard.entries.isNotEmpty()) {
            item {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "لیدربرد هفتگی کلن‌ها",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            items(weeklyLeaderboard.entries, key = { it.clanId }) { entry ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.White.copy(alpha = 0.04f))
                        .padding(vertical = 10.dp, horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "#${entry.rank}",
                        style = MaterialTheme.typography.titleMedium,
                        color = Yellow400,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.width(36.dp),
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(entry.name, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.SemiBold)
                        Text("[${entry.tag}]", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                    Text("${entry.score} امتیاز", color = MaterialTheme.colorScheme.onBackground, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }

        item { Spacer(modifier = Modifier.height(8.dp)) }
    }
}

@Composable
private fun ClanSearchRow(clan: ClanSummary, isPending: Boolean, onJoin: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(vertical = 10.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ClanBadge(tag = clan.tag)
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(clan.name, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium)
            Text(
                "${clan.memberCount}/${clan.capacity} عضو",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
        }
        if (isPending) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        } else {
            val isFull = clan.memberCount >= clan.capacity
            TextButton(onClick = onJoin, enabled = !isFull) {
                Text(if (isFull) "پره" else "پیوستن")
            }
        }
    }
}

// ============================================================================
// حالت: عضو یک کلن هست
// ============================================================================

@Composable
private fun MyClanContent(
    clan: MyClan,
    details: ClanDetails?,
    myUserId: String?,
    isLeader: Boolean,
    canManageMembers: Boolean,
    pendingTargetId: String?,
    weeklyLeaderboard: ClanWeeklyLeaderboard?,
    onOpenClanChat: () -> Unit,
    onLeave: () -> Unit,
    onKick: (String) -> Unit,
    onPromote: (String) -> Unit,
    onDemote: (String) -> Unit,
    onTransfer: (String) -> Unit,
    errorMessage: String?,
    successMessage: String?,
) {
    var showLeaveConfirm by remember { mutableStateOf(false) }
    val myWeeklyScore = weeklyLeaderboard?.entries?.firstOrNull { it.clanId == clan.id }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color.White.copy(alpha = 0.05f))
                    .padding(20.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ClanBadge(tag = clan.tag, size = 56.dp)
                    Spacer(modifier = Modifier.width(14.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(clan.name, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold)
                        Text(
                            "${details?.members?.size ?: 0}/${clan.capacity} عضو · نقش تو: ${clan.myRole.displayName}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                clan.description?.let { desc ->
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(desc, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (myWeeklyScore != null) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(imageVector = Icons.Filled.EmojiEvents, contentDescription = null, tint = Yellow400, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            "رتبه‌ی هفتگی #${myWeeklyScore.rank} · ${myWeeklyScore.score} امتیاز",
                            style = MaterialTheme.typography.bodySmall,
                            color = Yellow400,
                        )
                    }
                }
            }
        }

        item {
            Card(
                onClick = onOpenClanChat,
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.05f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp, horizontal = 18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(imageVector = Icons.AutoMirrored.Filled.Chat, contentDescription = null, tint = Blue500)
                    Spacer(modifier = Modifier.width(12.dp))
                    Text("چت کلن", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        item {
            Text(
                text = "اعضا",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
        }

        if (details == null) {
            item {
                Box(modifier = Modifier.fillMaxWidth().padding(vertical = 20.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = Blue500)
                }
            }
        } else {
            items(details.members, key = { it.userId }) { member ->
                ClanMemberRow(
                    member = member,
                    isMe = member.userId == myUserId,
                    canManage = canManageMembers && member.userId != myUserId,
                    isLeader = isLeader,
                    isPending = pendingTargetId == member.userId,
                    onKick = { onKick(member.userId) },
                    onPromote = { onPromote(member.userId) },
                    onDemote = { onDemote(member.userId) },
                    onTransfer = { onTransfer(member.userId) },
                )
            }
        }

        errorMessage?.let { item { ErrorBanner(message = it) } }
        successMessage?.let { item { SuccessBanner(message = it) } }

        item {
            Spacer(modifier = Modifier.height(8.dp))
            TextButton(onClick = { showLeaveConfirm = true }, modifier = Modifier.fillMaxWidth()) {
                Text("خروج از کلن", color = Red400)
            }
        }

        item { Spacer(modifier = Modifier.height(16.dp)) }
    }

    if (showLeaveConfirm) {
        Dialog(onDismissRequest = { showLeaveConfirm = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(Dark800)
                    .padding(20.dp),
            ) {
                Text(
                    text = if (isLeader) "چون رهبر کلن هستی، اگه عضو دیگه‌ای مونده باشه اول باید رهبری رو منتقل کنی" else "مطمئنی می‌خوای از کلن خارج بشی؟",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Spacer(modifier = Modifier.height(16.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = { showLeaveConfirm = false }) { Text("انصراف") }
                    TextButton(onClick = { showLeaveConfirm = false; onLeave() }) { Text("خروج", color = Red400) }
                }
            }
        }
    }
}

@Composable
private fun ClanMemberRow(
    member: ClanMemberInfo,
    isMe: Boolean,
    canManage: Boolean,
    isLeader: Boolean,
    isPending: Boolean,
    onKick: () -> Unit,
    onPromote: () -> Unit,
    onDemote: () -> Unit,
    onTransfer: () -> Unit,
) {
    var showMenu by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .padding(vertical = 10.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(Brush.linearGradient(colors = listOf(Blue500, Dark800))),
            contentAlignment = Alignment.Center,
        ) {
            Text(member.displayName.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
        }
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(member.displayName, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.SemiBold)
                if (isMe) {
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("(خودت)", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                }
            }
            RoleChip(role = member.role)
        }

        if (isPending) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        } else if (canManage) {
            Box {
                IconButton(onClick = { showMenu = true }) {
                    Icon(imageVector = Icons.Filled.MoreVert, contentDescription = "مدیریت عضو", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                    if (member.role == ClanRole.MEMBER) {
                        DropdownMenuItem(
                            text = { Text("ارتقا به معاون") },
                            leadingIcon = { Icon(Icons.Filled.ArrowUpward, contentDescription = null) },
                            onClick = { showMenu = false; onPromote() },
                        )
                    }
                    if (member.role == ClanRole.DEPUTY) {
                        DropdownMenuItem(
                            text = { Text("تنزل به عضو عادی") },
                            leadingIcon = { Icon(Icons.Filled.PersonRemove, contentDescription = null) },
                            onClick = { showMenu = false; onDemote() },
                        )
                    }
                    if (isLeader) {
                        DropdownMenuItem(
                            text = { Text("انتقال رهبری") },
                            leadingIcon = { Icon(Icons.Filled.SwapHoriz, contentDescription = null) },
                            onClick = { showMenu = false; onTransfer() },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("اخراج از کلن", color = Red400) },
                        leadingIcon = { Icon(Icons.Filled.PersonRemove, contentDescription = null, tint = Red400) },
                        onClick = { showMenu = false; onKick() },
                    )
                }
            }
        }
    }
}

@Composable
private fun RoleChip(role: ClanRole) {
    val color = when (role) {
        ClanRole.LEADER -> Yellow400
        ClanRole.DEPUTY -> Blue500
        ClanRole.MEMBER -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (role == ClanRole.LEADER) {
            Icon(imageVector = Icons.Filled.MilitaryTech, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
            Spacer(modifier = Modifier.width(4.dp))
        }
        Text(role.displayName, style = MaterialTheme.typography.bodySmall, color = color)
    }
}

@Composable
private fun ClanBadge(tag: String, size: androidx.compose.ui.unit.Dp = 44.dp) {
    Box(
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(12.dp))
            .background(Brush.linearGradient(colors = listOf(Blue500, Color(0xFF1D4ED8)))),
        contentAlignment = Alignment.Center,
    ) {
        Icon(imageVector = Icons.Filled.Groups, contentDescription = null, tint = Color.White)
    }
}

@Composable
private fun CreateClanDialog(isLoading: Boolean, onDismiss: () -> Unit, onCreate: (String, String, String?) -> Unit) {
    var name by remember { mutableStateOf("") }
    var tag by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(20.dp))
                .background(Dark800)
                .padding(20.dp),
        ) {
            Text("ساخت کلن جدید", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold)
            Spacer(modifier = Modifier.height(16.dp))

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("نام کلن") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = MaterialTheme.colorScheme.onBackground,
                    unfocusedTextColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = tag,
                onValueChange = { if (it.length <= 6) tag = it.uppercase() },
                label = { Text("مخفف (۲ تا ۶ حرف)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = MaterialTheme.colorScheme.onBackground,
                    unfocusedTextColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
            Spacer(modifier = Modifier.height(10.dp))
            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                label = { Text("توضیحات (اختیاری)") },
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = MaterialTheme.colorScheme.onBackground,
                    unfocusedTextColor = MaterialTheme.colorScheme.onBackground,
                ),
            )

            Spacer(modifier = Modifier.height(18.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("انصراف") }
                Spacer(modifier = Modifier.width(4.dp))
                TextButton(
                    onClick = { onCreate(name, tag, description) },
                    enabled = !isLoading && name.trim().length >= 3 && tag.trim().length >= 2,
                ) {
                    if (isLoading) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    } else {
                        Text("ساخت")
                    }
                }
            }
        }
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
        Icon(imageVector = Icons.Filled.ErrorOutline, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(18.dp))
        Spacer(modifier = Modifier.width(8.dp))
        Text(text = message, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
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
        Text(text = message, style = MaterialTheme.typography.bodyMedium, color = Green500)
    }
}