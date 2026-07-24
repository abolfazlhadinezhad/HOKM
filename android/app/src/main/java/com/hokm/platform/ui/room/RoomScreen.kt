package com.hokm.platform.ui.room

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PersonOutline
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.Friend
import com.hokm.platform.ui.chat.GameChatFab
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Blue700
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green500
import com.hokm.platform.voice.VoiceChatBar
import kotlinx.coroutines.delay

@Composable
fun RoomScreen(
    roomId: String,
    mode: String = "CASUAL",
    onGameStarted: (String) -> Unit,
    onLeaveRoom: () -> Unit,
    viewModel: RoomViewModel = viewModel(),
) {
    val roomState by viewModel.roomState.collectAsState()
    val clipboardManager = LocalClipboardManager.current
    val isAiRoom = mode == "AI"
    // اتاق‌هایی که از صف matchmaking (CASUAL/RANKED واقعی، نه ساخت دستی) اومدن:
    // سرور خودش وقتی گروه ۴نفره رو تشکیل می‌ده بلافاصله game:start رو هم صدا
    // می‌زنه (نگاه کن به notifyMatchFormed سمت سرور)، پس اینجا هیچ میزبانی نباید
    // دستی منتظر بمونه - فقط باید صبر کنیم تا game:started برسه، دقیقاً مثل AI.
    val isMatchmakingRoom = mode == "MATCHMAKING_CASUAL" || mode == "MATCHMAKING_RANKED"
    val skipsLobby = isAiRoom || isMatchmakingRoom

    var didLeaveExplicitly by remember { mutableStateOf(false) }
    var justCopied by remember { mutableStateOf(false) }
    var didAutoStart by remember { mutableStateOf(false) }
    var showInviteFriendDialog by remember { mutableStateOf(false) }

    LaunchedEffect(roomId) {
        // برای اتاق‌های matchmaking، سوکت از قبل (توسط MatchmakingScreen) وارد
        // این room شده - room:join دوباره فقط خطای ALREADY_IN_ROOM می‌گیره،
        // پس joinRoom خودش این حالت رو تشخیص می‌ده و کاری نمی‌کنه.
        viewModel.joinRoom(roomId)
    }

    LaunchedEffect(roomState) {
        if (roomState?.gameStarted == true) {
            onGameStarted(roomId)
        } else if (
            isAiRoom && !didAutoStart &&
            roomState?.playerCount == 4 && roomState?.yourSeat == 0
        ) {
            // بازی سریع با ربات: چون mode='AI' بوده، سرور همون لحظه‌ی ساخت روم هر ۳
            // صندلی خالی رو با ربات پر کرده - پس بدون نمایش اتاق انتظار/کد دعوت،
            // بلافاصله (و فقط یک‌بار) خودمون بازی رو شروع می‌کنیم.
            didAutoStart = true
            viewModel.startGame()
        }
        // برای isMatchmakingRoom عمداً کاری شبیه بالا انجام نمی‌دیم - شروع بازی
        // اونجا مسئولیت سروره (نه میزبان)، پس فقط منتظر gameStarted=true می‌مونیم
        // که در شرط اول همین LaunchedEffect پوشش داده شده.
    }

    LaunchedEffect(justCopied) {
        if (justCopied) {
            delay(1400)
            justCopied = false
        }
    }

    // مهم: وقتی این Composable از بین می‌ره چون بازی شروع شده و داریم به GameScreen
    // می‌ریم، نباید room:leave واقعی به سرور بفرستیم - وگرنه سرور صندلی رو خالی
    // می‌کنه و roomState (شامل usernameها) هم پاک می‌شه که GameScreen بهش نیاز داره.
    // فقط وقتی کاربر صریحاً دکمه‌ی «ترک اتاق» رو زده باشه leaveRoom() صدا زده می‌شه.
    DisposableEffect(Unit) {
        onDispose {
            if (!didLeaveExplicitly && roomState?.gameStarted != true) {
                viewModel.leaveRoom()
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        if (skipsLobby) {
            // بازی سریع با ربات یا اتاق حاصل از matchmaking: نه کد دعوتی معنی داره
            // (کسی قرار نیست باهاش وارد بشه) نه صندلی‌ای برای مدیریت دستی هست -
            // فقط یک لودینگ کوتاه تا game:started برسه.
            AiRoomLoadingView(
                isMatchmaking = isMatchmakingRoom,
                onCancel = {
                    didLeaveExplicitly = true
                    viewModel.leaveRoom()
                    onLeaveRoom()
                },
            )
        } else {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp),
            ) {
                RoomTopBar(
                    onLeave = {
                        didLeaveExplicitly = true
                        viewModel.leaveRoom()
                        onLeaveRoom()
                    },
                )

                // فاز ۱۲ - ویس‌چت فقط در اتاق‌انتظار روم‌های PRIVATE فعاله (قبل
                // از شروع بازی توسط حاکم) - CASUAL/RANKED/AI/matchmaking این
                // پنجره‌ی لابی رو ندارن (نگاه کن به phase12-voice-api.md سمت
                // سرور). خودِ VoiceChatBar هم اگه پنجره بسته باشه چیزی نشون
                // نمی‌ده، ولی این شرط اضافه از ساخت بی‌مورد VoiceChatViewModel
                // برای بقیه‌ی حالت‌ها جلوگیری می‌کنه.
                if (mode == "PRIVATE") {
                    Spacer(modifier = Modifier.height(4.dp))
                    VoiceChatBar()
                }

                Spacer(modifier = Modifier.height(8.dp))

                InviteTicket(
                    inviteCode = roomState?.inviteCode,
                    justCopied = justCopied,
                    onCopy = { code ->
                        clipboardManager.setText(AnnotatedString(code))
                        justCopied = true
                    },
                )

                if ((roomState?.playerCount ?: 0) < 4) {
                    Spacer(modifier = Modifier.height(10.dp))
                    TextButton(
                        onClick = {
                            viewModel.loadFriends()
                            showInviteFriendDialog = true
                        },
                    ) {
                        Icon(
                            imageVector = Icons.Filled.PersonAdd,
                            contentDescription = null,
                            tint = Blue500,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(text = "دعوت مستقیم دوست", color = Blue500)
                    }
                }

                Spacer(modifier = Modifier.height(28.dp))

                Text(
                    text = "بازیکنان (${roomState?.playerCount ?: 0}/۴)",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )

                Spacer(modifier = Modifier.height(16.dp))

                SeatGrid(
                    seats = (0 until 4).map { seat -> roomState?.seats?.getOrNull(seat) to seat },
                    isHost = roomState?.yourSeat == 0,
                    onAddBot = { seat -> viewModel.addBot(seat) },
                )

                Spacer(modifier = Modifier.weight(1f))

                BottomAction(
                    isLoading = viewModel.isLoading,
                    isHost = roomState?.yourSeat == 0,
                    allPlayersReady = roomState?.playerCount == 4,
                    onStartGame = { viewModel.startGame() },
                )

                viewModel.errorMessage?.let { error ->
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = error,
                        color = MaterialTheme.colorScheme.error,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Spacer(modifier = Modifier.height(20.dp))
            }

            GameChatFab(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(bottom = 90.dp, end = 4.dp),
            )

            if (showInviteFriendDialog) {
                InviteFriendDialog(
                    friends = viewModel.friends,
                    isLoading = viewModel.isLoadingFriends,
                    invitingFriendId = viewModel.invitingFriendId,
                    feedback = viewModel.inviteFeedback,
                    onInvite = { friend -> viewModel.inviteFriend(friend.userId, friend.displayName) },
                    onDismiss = {
                        showInviteFriendDialog = false
                        viewModel.dismissInviteFeedback()
                    },
                )
            }
        }
    }
}

/**
 * حالت انتظار کوتاه بین ساخت/پیدا شدن روم و رسیدن game:started - بدون کد
 * دعوت و بدون مدیریت صندلی. هم برای «بازی سریع با ربات» (mode=AI) و هم برای
 * روم‌های حاصل از matchmaking (که سرور خودش همه‌ی ۴ صندلی رو قبلاً پر کرده
 * و در همون لحظه بازی رو شروع می‌کنه) استفاده می‌شه.
 */
@Composable
private fun AiRoomLoadingView(isMatchmaking: Boolean = false, onCancel: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(3) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(Brush.linearGradient(colors = listOf(Color(0xFF7C3AED), Color(0xFF5B21B6)))),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (isMatchmaking) Icons.Filled.PersonOutline else Icons.Filled.SmartToy,
                        contentDescription = null,
                        tint = Color.White,
                    )
                }
            }
        }
        Spacer(modifier = Modifier.height(24.dp))
        CircularProgressIndicator(color = Blue500)
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = "در حال آماده‌سازی میز...",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = if (isMatchmaking) "بازیکنان پیدا شدن، بازی داره شروع می‌شه" else "چند لحظه دیگه بازی با ربات‌ها شروع می‌شه",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(28.dp))
        TextButton(onClick = onCancel) {
            Text(text = "انصراف", color = MaterialTheme.colorScheme.error)
        }
    }
}

@Composable
private fun RoomTopBar(onLeave: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onLeave) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = "ترک اتاق",
                tint = MaterialTheme.colorScheme.error,
            )
        }
        Text(
            text = "اتاق انتظار",
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.weight(1f),
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.width(48.dp)) // تعادل بصری در برابر دکمه‌ی سمت چپ
    }
}

/** کارت کد دعوت به شکل یک «بلیط» با لبه‌ی نقطه‌چین‌مانند و دکمه‌ی کپی. */
@Composable
private fun InviteTicket(inviteCode: String?, justCopied: Boolean, onCopy: (String) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(Brush.linearGradient(colors = listOf(Blue700, Blue500)))
            .padding(vertical = 20.dp, horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "کد دعوت",
            style = MaterialTheme.typography.bodyMedium,
            color = Color.White.copy(alpha = 0.85f),
        )
        Spacer(modifier = Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = inviteCode ?: "······",
                style = MaterialTheme.typography.headlineLarge,
                color = Color.White,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 4.sp,
            )
            Spacer(modifier = Modifier.width(12.dp))
            IconButton(
                onClick = { inviteCode?.let(onCopy) },
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.18f)),
            ) {
                Icon(
                    imageVector = Icons.Filled.ContentCopy,
                    contentDescription = "کپی کد",
                    tint = Color.White,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = if (justCopied) "کپی شد ✓" else "برای دعوت دوستات این کد رو بفرست",
            style = MaterialTheme.typography.bodySmall,
            color = Color.White.copy(alpha = 0.8f),
        )
    }
}

/**
 * دیالوگ انتخاب یک دوست برای دعوت مستقیم به این room (room:invite_friend).
 * فقط دوستانی که همین الان آنلاینن دعوتشون واقعاً می‌رسه - فیدبک تحویل/عدم‌تحویل
 * پایین دیالوگ نشون داده می‌شه (نگاه کن به RoomViewModel#inviteFriend).
 */
@Composable
private fun InviteFriendDialog(
    friends: List<Friend>,
    isLoading: Boolean,
    invitingFriendId: String?,
    feedback: String?,
    onInvite: (Friend) -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 240.dp, max = 460.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(Dark800)
                .padding(vertical = 16.dp),
        ) {
            Text(
                text = "دعوت مستقیم دوست",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 20.dp),
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "فقط دوستان آنلاینت این دعوت رو بلافاصله می‌بینن",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 20.dp),
            )
            Spacer(modifier = Modifier.height(12.dp))

            Box(modifier = Modifier.weight(1f, fill = false)) {
                if (isLoading && friends.isEmpty()) {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = Blue500)
                    }
                } else if (friends.isEmpty()) {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "هنوز دوستی اضافه نکردی",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxWidth(),
                        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 4.dp),
                    ) {
                        items(friends, key = { it.userId }) { friend ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(36.dp)
                                        .clip(CircleShape)
                                        .background(Brush.linearGradient(colors = listOf(Blue500, Blue700))),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = friend.displayName.take(1).uppercase(),
                                        color = Color.White,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                Spacer(modifier = Modifier.width(10.dp))
                                Text(
                                    text = friend.displayName,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onBackground,
                                    modifier = Modifier.weight(1f),
                                )
                                if (invitingFriendId == friend.userId) {
                                    CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                                } else {
                                    TextButton(onClick = { onInvite(friend) }) {
                                        Text(text = "دعوت", color = Blue500)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            feedback?.let {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodySmall,
                    color = Green500,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                )
            }

            Spacer(modifier = Modifier.height(12.dp))
            TextButton(onClick = onDismiss, modifier = Modifier.padding(horizontal = 20.dp)) {
                Text(text = "بستن")
            }
        }
    }
}

@Composable
private fun SeatGrid(
    seats: List<Pair<SeatInfo?, Int>>,
    isHost: Boolean,
    onAddBot: (Int) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        seats.chunked(2).forEach { rowSeats ->
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                rowSeats.forEach { (seatInfo, seatNumber) ->
                    SeatTile(
                        seatNumber = seatNumber,
                        playerName = seatInfo?.username,
                        isYou = seatInfo?.isYou == true,
                        isHost = seatNumber == 0,
                        isBot = seatInfo?.isBot == true,
                        // میزبان می‌تونه فقط صندلی‌های خالی رو با ربات پر کنه؛ صندلی خودش (seat 0)
                        // هیچ‌وقت خالی نیست. صندلی‌هایی که از قبل با ربات پر شدن (isBot=true) هم
                        // نباید دوباره «قابل افزودن» نشون داده بشن، حتی اگه username همچنان null باشه.
                        canAddBot = isHost && seatInfo?.username == null && seatInfo?.isBot != true,
                        onAddBot = { onAddBot(seatNumber) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun SeatTile(
    seatNumber: Int,
    playerName: String?,
    isYou: Boolean,
    isHost: Boolean,
    isBot: Boolean,
    canAddBot: Boolean,
    onAddBot: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // یک صندلی «اشغال‌شده»ست اگه یا بازیکن واقعی توش باشه (playerName != null) یا
    // ربات (isBot=true) - بک‌اند برای صندلی‌های ربات همیشه displayName را null
    // می‌فرسته، پس تکیه‌ی صرف به playerName باعث می‌شد صندلی‌های پرِ ربات به‌اشتباه
    // «خالی» و قابل «افزودن ربات» دوباره نشون داده بشن.
    val occupied = playerName != null || isBot
    val pulse = rememberInfiniteTransition(label = "emptySeatPulse")
    val pulseAlpha by pulse.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.7f,
        animationSpec = infiniteRepeatable(tween(1100, easing = LinearEasing), RepeatMode.Reverse),
        label = "emptySeatPulseAlpha",
    )

    Column(
        modifier = modifier
            .aspectRatio(1.4f)
            .clip(RoundedCornerShape(16.dp))
            .background(if (occupied) Color.White.copy(alpha = 0.07f) else Color.White.copy(alpha = 0.03f))
            .border(
                width = if (isYou) 1.5.dp else 1.dp,
                color = if (isYou) {
                    Green500
                } else if (occupied) {
                    Color.White.copy(alpha = 0.14f)
                } else {
                    Color.White.copy(alpha = pulseAlpha * 0.18f)
                },
                shape = RoundedCornerShape(16.dp),
            )
            .then(
                if (canAddBot) {
                    Modifier.clickable(onClick = onAddBot)
                } else {
                    Modifier
                },
            )
            .padding(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(
                    if (isBot) {
                        Brush.linearGradient(colors = listOf(Color(0xFF7C3AED), Color(0xFF5B21B6)))
                    } else if (occupied) {
                        Brush.linearGradient(colors = listOf(Blue500, Blue700))
                    } else {
                        Brush.linearGradient(colors = listOf(Color.White.copy(alpha = 0.06f), Color.White.copy(alpha = 0.03f)))
                    }
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (isBot) {
                Icon(
                    imageVector = Icons.Filled.SmartToy,
                    contentDescription = "ربات",
                    tint = Color.White,
                    modifier = Modifier.size(20.dp),
                )
            } else if (occupied) {
                Text(
                    text = playerName!!.take(1).uppercase(),
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                )
            } else if (canAddBot) {
                Icon(
                    imageVector = Icons.Filled.PersonAdd,
                    contentDescription = "افزودن ربات",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                    modifier = Modifier.size(20.dp),
                )
            } else {
                Icon(
                    imageVector = Icons.Filled.PersonOutline,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
                    modifier = Modifier.size(20.dp),
                )
            }
        }
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = playerName ?: if (isBot) "ربات" else if (canAddBot) "افزودن ربات" else "صندلی ${seatNumber + 1} خالی",
            style = MaterialTheme.typography.bodySmall,
            color = if (occupied) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            textAlign = TextAlign.Center,
        )
        if (isHost || isYou || isBot) {
            Spacer(modifier = Modifier.height(2.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (isHost) {
                    Icon(
                        imageVector = Icons.Filled.Star,
                        contentDescription = "میزبان",
                        tint = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.size(12.dp),
                    )
                }
                if (isYou) {
                    Text(
                        text = "شما",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.secondary,
                        fontSize = 10.sp,
                    )
                }
                if (isBot) {
                    Text(
                        text = "ربات",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFFA78BFA),
                        fontSize = 10.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun BottomAction(
    isLoading: Boolean,
    isHost: Boolean,
    allPlayersReady: Boolean,
    onStartGame: () -> Unit,
) {
    if (isLoading) {
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }

    if (isHost) {
        Card(
            onClick = onStartGame,
            enabled = allPlayersReady,
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = Color.Transparent),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        if (allPlayersReady) {
                            Brush.linearGradient(colors = listOf(Green500, Color(0xFF16A34A)))
                        } else {
                            Brush.linearGradient(
                                colors = listOf(Color.White.copy(alpha = 0.06f), Color.White.copy(alpha = 0.06f)),
                            )
                        }
                    )
                    .padding(vertical = 16.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Filled.PlayArrow,
                    contentDescription = null,
                    tint = if (allPlayersReady) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = if (allPlayersReady) "شروع بازی" else "منتظر تکمیل ۴ نفر...",
                    style = MaterialTheme.typography.titleLarge,
                    color = if (allPlayersReady) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    } else {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(Color.White.copy(alpha = 0.05f))
                .padding(vertical = 14.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            Text(
                text = "منتظر شروع بازی توسط میزبان...",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
    }
}