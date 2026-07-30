package com.hokm.platform.ui.game

import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.MonetizationOn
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.Suit
import com.hokm.platform.ui.chat.GameChatFab
import com.hokm.platform.voice.VoiceChatBar

@Composable
fun GameScreen(
    roomId: String,
    onLeaveGame: () -> Unit,
    viewModel: GameViewModel = viewModel(),
) {
    val gameState by viewModel.gameState.collectAsState()
    var collectingToward by remember { mutableStateOf<Int?>(null) }
    var transientError by remember { mutableStateOf<String?>(null) }
    // نتیجه‌ی آخرین دوری که تموم شده - فقط چند ثانیه نمایش داده می‌شه، چون سرور
    // خودش خودکار دور بعدی رو شروع می‌کنه (بر خلاف roundResult قدیمی که تا
    // رسیدن game:state بعدی که هیچ‌وقت نمی‌رسید، برای همیشه رو صفحه می‌موند).
    var lastRoundOver by remember { mutableStateOf<com.hokm.platform.data.socket.RoundOverEvent?>(null) }
    // نتیجه‌ی پایان کل بازی (match) - یک تیم به ۷ ست رسیده. این دائمیه (تا وقتی کاربر خارج بشه).
    var matchResult by remember { mutableStateOf<com.hokm.platform.domain.MatchResult?>(null) }
    // انیمیشن پخش تکیِ تعیین حاکم (game:started) - وقتی revealSequence خالی باشه
    // (دور دوم به بعد)، این هرگز ست نمی‌شه و overlay اصلاً رندر نمی‌شه.
    var hakemReveal by remember { mutableStateOf<com.hokm.platform.data.socket.HakemRevealEvent?>(null) }

    LaunchedEffect(roomId) {
        viewModel.connectToGame(roomId)
    }

    DisposableEffect(Unit) {
        onDispose { viewModel.disconnect() }
    }

    // وقتی سرور برنده‌ی دست رو اعلام کرد، چند صد میلی‌ثانیه کارت‌ها رو به سمت اون صندلی جمع کن
    // قبل از این‌که game:state بعدی (با دست خالی‌شده‌ی روی میز) بشینه جای این انیمیشن.
    LaunchedEffect(Unit) {
        viewModel.trickResult.collect { event ->
            collectingToward = event.winningSeat
            kotlinx.coroutines.delay(420)
            collectingToward = null
        }
    }

    // شروع بازی/دور: اگه revealSequence خالی نباشه، پخش تکیِ تعیین حاکم رو نشون بده.
    LaunchedEffect(Unit) {
        viewModel.hakemReveal.collect { event ->
            hakemReveal = if (event.revealSequence.isNotEmpty()) event else null
        }
    }

    // پایان یک دور (ست): ~۱ ثانیه یک overlay نتیجه نشون بده - سرور خودش بعد از
    // همون مکث، دور بعدی رو خودکار شروع می‌کنه (مگر این‌که بازی کلاً تموم شده باشه).
    LaunchedEffect(Unit) {
        viewModel.roundOver.collect { event ->
            lastRoundOver = event
            kotlinx.coroutines.delay(1400)
            lastRoundOver = null
        }
    }

    // پایان کل بازی (match): یک تیم به ۷ ست رسیده - این overlay تا خروج کاربر می‌مونه.
    LaunchedEffect(Unit) {
        viewModel.matchOver.collect { event ->
            matchResult = event
        }
    }

    LaunchedEffect(Unit) {
        viewModel.errorMessage.collect { message ->
            transientError = message
            kotlinx.coroutines.delay(2200)
            transientError = null
        }
    }

    val state = gameState
    // در لحظه‌ی game:started ممکنه state?.yourSeat هنوز -1/قدیمی باشه (سرور همیشه
    // game:started رو قبل از game:state می‌فرسته) - resolveYourSeat به roomState
    // فال‌بک می‌کنه که زودتر پر می‌شه، پس انیمیشن تعیین حاکم موقعیت درست رو می‌بینه.
    val yourSeat = viewModel.resolveYourSeat()

    fun relativeSeatOf(seat: Int): Int {
        if (yourSeat < 0) return seat
        return ((seat - yourSeat) + 4) % 4
    }

    FeltTableBackground(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            GameHeaderBar(
                phase = state?.phase,
                hokmSuit = state?.hokmSuit,
                scoreState = state?.scoreState,
                setsWon = state?.setsWon ?: emptyList(),
                roundNumber = state?.roundNumber ?: 1,
                isMyTurn = state?.isMyTurn == true,
                onLeave = {
                    viewModel.leaveGame()
                    onLeaveGame()
                },
            )

            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                // صندلی روبه‌رو (بالا)
                val topSeatView = state?.seats?.firstOrNull { relativeSeatOf(it.seat) == 2 }
                OpponentPod(
                    seatLabel = ((topSeatView?.seat ?: 0) + 1).toString(),
                    username = topSeatView?.username,
                    cardCount = topSeatView?.cardCount ?: 0,
                    isHakem = topSeatView?.isHakem == true,
                    isBot = topSeatView?.isBot == true,
                    isTurn = state?.turnSeat == topSeatView?.seat && state?.phase == "PLAYING",
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = 8.dp),
                )

                // صندلی چپ
                val leftSeatView = state?.seats?.firstOrNull { relativeSeatOf(it.seat) == 3 }
                OpponentPod(
                    seatLabel = ((leftSeatView?.seat ?: 0) + 1).toString(),
                    username = leftSeatView?.username,
                    cardCount = leftSeatView?.cardCount ?: 0,
                    isHakem = leftSeatView?.isHakem == true,
                    isBot = leftSeatView?.isBot == true,
                    isTurn = state?.turnSeat == leftSeatView?.seat && state?.phase == "PLAYING",
                    horizontal = true,
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .padding(start = 8.dp),
                )

                // صندلی راست
                val rightSeatView = state?.seats?.firstOrNull { relativeSeatOf(it.seat) == 1 }
                OpponentPod(
                    seatLabel = ((rightSeatView?.seat ?: 0) + 1).toString(),
                    username = rightSeatView?.username,
                    cardCount = rightSeatView?.cardCount ?: 0,
                    isHakem = rightSeatView?.isHakem == true,
                    isBot = rightSeatView?.isBot == true,
                    isTurn = state?.turnSeat == rightSeatView?.seat && state?.phase == "PLAYING",
                    horizontal = true,
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .padding(end = 8.dp),
                )

                // دکمه‌ی شناور چت داخل بازی (chat:game_send) - گوشه‌ی بالا-چپ میز که با
                // هیچ‌کدوم از صندلی‌ها/کارت‌های وسط میز تداخل نداره.
                GameChatFab(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(top = 4.dp, start = 4.dp)
                        .size(44.dp),
                )

                // وسط میز: کارت‌های دست جاری
                Box(modifier = Modifier.align(Alignment.Center)) {
                    if (state?.currentTrick.isNullOrEmpty() && collectingToward == null && hakemReveal == null) {
                        EmptyTrickHint()
                    }
                    TrickArea(
                        cards = state?.currentTrick ?: emptyList(),
                        relativeSeatOf = ::relativeSeatOf,
                        collectingToward = collectingToward,
                    )
                }

                // انیمیشن تعیین حاکم: پخش تکی کارت‌ها تا اولین آس
                hakemReveal?.let { reveal ->
                    HakemRevealOverlay(
                        revealSequence = reveal.revealSequence,
                        hakemSeat = reveal.hakemSeat,
                        relativeSeatOf = ::relativeSeatOf,
                        seatLabel = { seat ->
                            state?.seats?.firstOrNull { it.seat == seat }?.username
                                ?: "بازیکن ${seat + 1}"
                        },
                        onDone = { hakemReveal = null },
                        modifier = Modifier.align(Alignment.Center),
                    )
                }

                // بج نوبت شما، پایین‌تر از مرکز - قبلاً بدون هیچ انیمیشنی یهو ظاهر/محو می‌شد،
                // الان با یه pop-in (فید + کمی مقیاس از پایین) وارد می‌شه، هم‌سو با بقیه‌ی
                // overlay ها و پیام‌های گذرای دیگه‌ی این صفحه.
                androidx.compose.animation.AnimatedVisibility(
                    visible = state?.isMyTurn == true,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 130.dp),
                    enter = fadeIn(animationSpec = tween(220)) +
                        androidx.compose.animation.scaleIn(
                            initialScale = 0.7f,
                            animationSpec = tween(220, easing = androidx.compose.animation.core.EaseOutBack),
                        ),
                    exit = fadeOut(animationSpec = tween(150)),
                ) {
                    Text(
                        text = "نوبت شماست",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.secondary,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.Black.copy(alpha = 0.35f))
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                    )
                }

                // پیام خطای گذرا (مثلاً باید از خال درخواستی بازی کنی)
                androidx.compose.animation.AnimatedVisibility(
                    visible = transientError != null,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 170.dp),
                    enter = fadeIn() + slideInVertically(animationSpec = tween(200)) { it / 2 },
                    exit = fadeOut() + slideOutVertically(animationSpec = tween(200)) { it / 2 },
                ) {
                    Text(
                        text = transientError ?: "",
                        color = Color.White,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.error.copy(alpha = 0.9f))
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }

            // ردیف دست بازیکن + دکمه‌های انتخاب حکم (اگه لازم باشه)
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                if (state?.phase == "HOKM_SELECTION" && state.isHakem) {
                    HokmSelectionRow(onChooseHokm = { suit -> viewModel.chooseHokm(suit) })
                    Spacer(modifier = Modifier.height(8.dp))
                } else if (state?.phase == "HOKM_SELECTION") {
                    val hakemName = state.seats.firstOrNull { it.seat == state.hakemSeat }?.username ?: "حاکم"
                    Text(
                        text = "منتظر انتخاب خال حکم توسط $hakemName ...",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.padding(bottom = 8.dp),
                    )
                }

                PlayerHandArc(
                    cards = state?.hand ?: emptyList(),
                    playableIds = state?.playableCardIds() ?: emptySet(),
                    isMyTurn = state?.isMyTurn == true,
                    onCardClick = { cardId -> viewModel.playCard(cardId) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(110.dp),
                )

                Spacer(modifier = Modifier.height(4.dp))
            }
        }

        // پوشش موقت پایان یک دور - چند ثانیه نمایش داده می‌شه و خودش محو می‌شه؛
        // سرور خودکار دور بعدی رو شروع می‌کنه (مگر این‌که matchResult ست شده باشه).
        lastRoundOver?.let { event ->
            if (matchResult == null) {
                RoundOverOverlay(result = event, yourTeam = state?.yourTeam ?: -1)
            }
        }

        // پوشش پایان کل بازی - یک تیم به ۷ ست رسیده، بازی تمومه.
        matchResult?.let { result ->
            MatchOverOverlay(
                result = result,
                yourTeam = state?.yourTeam ?: -1,
                yourSeat = state?.yourSeat ?: -1,
                onLeave = {
                    viewModel.leaveGame()
                    onLeaveGame()
                },
            )
        }

        // فاز ۱۲ - ویس‌چت. عمداً به‌عنوان یک لایه‌ی مستقل، *بعد* از هر دو
        // overlay بالا (round-over/match-over) رسم می‌شه تا همیشه روی هر دو
        // قابل‌دسترسی بمونه - چون پنجره‌ی واقعی ویس (که سرور کنترلش می‌کنه،
        // نگاه کن به VoiceChatViewModel) با طول عمر این overlay ها یکی نیست:
        // RoundOverOverlay فقط ۱٫۴ ثانیه‌ی محلی نمایش داده می‌شه در حالی که
        // پنجره‌ی ویس واقعی ۱۰ ثانیه بازه، و ممکنه کاربر وسط دور بعدی (که
        // زودتر شروع شده) هنوز بخواد صحبت کنه. خودِ VoiceChatBar وقتی سرور
        // پنجره رو نبسته باشه (چه وسط RoundOverOverlay، چه وسط MatchOverOverlay،
        // چه وسط گیم‌پلی معمولی) نمایش داده می‌شه، و در غیر این صورت کاملاً
        // غایبه - پس نیازی به شرط دستی روی state?.phase نیست.
        Box(modifier = Modifier.fillMaxWidth()) {
            VoiceChatBar(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 4.dp),
            )
        }
    }
}

@Composable
private fun GameHeaderBar(
    phase: String?,
    hokmSuit: String?,
    scoreState: com.hokm.platform.domain.ScoreState?,
    setsWon: List<Int>,
    roundNumber: Int,
    isMyTurn: Boolean,
    onLeave: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.Black.copy(alpha = 0.25f))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        IconButton(onClick = onLeave) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = "ترک بازی",
                tint = MaterialTheme.colorScheme.error,
            )
        }

        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = phaseLabel(phase),
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.primary,
            )
            // امتیاز ست‌های کل بازی (چند دور برده شده) - این جمع‌کل بازیه، نه فقط دست‌های دور جاری.
            val ourSets = setsWon.getOrElse(0) { 0 }
            val opponentSets = setsWon.getOrElse(1) { 0 }
            Text(
                text = "ست‌ها: $ourSets - $opponentSets  •  دور $roundNumber",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.tertiary,
            )
            scoreState?.let { score ->
                Spacer(modifier = Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TrickCountBadge(
                        label = "تیم ما",
                        count = score.tricksWon.getOrElse(0) { 0 },
                        color = com.hokm.platform.ui.theme.Green500,
                    )
                    TrickCountBadge(
                        label = "تیم حریف",
                        count = score.tricksWon.getOrElse(1) { 0 },
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
        }

        val suit = hokmSuit?.let { runCatching { Suit.valueOf(it) }.getOrNull() }
        if (suit != null) {
            HokmBadge(suit = suit)
        } else {
            Spacer(modifier = Modifier.size(40.dp))
        }
    }
}

/** یک نشان کوچک و پررنگ برای تعداد دست‌های برده‌شده‌ی هر تیم توی دور جاری - قبلاً این عدد فقط
 * یک متن ساده و کم‌رنگ بود و به‌سختی توی هیجان بازی دیده می‌شد. */
@Composable
private fun TrickCountBadge(label: String, count: Int, color: Color) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(color.copy(alpha = 0.18f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = color,
        )
        Spacer(modifier = Modifier.width(6.dp))
        Text(
            text = "$count",
            style = MaterialTheme.typography.titleMedium,
            color = color,
            fontWeight = FontWeight.ExtraBold,
        )
    }
}

private fun phaseLabel(phase: String?): String = when (phase) {
    "HAKEM_SELECTION" -> "تعیین حاکم"
    "HOKM_SELECTION" -> "انتخاب خال حکم"
    "PLAYING" -> "مرحله‌ی بازی"
    "ROUND_OVER" -> "پایان دور"
    else -> "در انتظار..."
}

@Composable
private fun HokmSelectionRow(onChooseHokm: (String) -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = "خال حکم را انتخاب کنید",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Suit.entries.forEach { suit ->
                val color = when (suit) {
                    Suit.HEARTS, Suit.DIAMONDS -> Color(0xFFDC2626)
                    Suit.SPADES, Suit.CLUBS -> Color(0xFF0F172A)
                }
                Box(
                    modifier = Modifier
                        .size(56.dp, 44.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.White)
                        .clickable { onChooseHokm(suit.name) },
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = suit.symbol, color = color, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun RoundOverOverlay(
    result: com.hokm.platform.data.socket.RoundOverEvent,
    yourTeam: Int,
) {
    val youWon = result.winningTeam == yourTeam

    // پس‌زمینه‌ی نیمه‌شفاف با فید ساده وارد می‌شه، ولی خودِ کارت نتیجه با یه ورود
    // فنری (کمی از پایین + مقیاس) که حس "افتادن نتیجه روی میز" رو بده - قبلاً کل
    // overlay بدون هیچ انیمیشنی یهو ظاهر می‌شد.
    var entered by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { entered = true }
    val cardProgress by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(280, easing = androidx.compose.animation.core.EaseOutBack),
        label = "roundOverEntry",
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.6f)),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .graphicsLayer {
                    translationY = (1f - cardProgress) * 40.dp.toPx()
                    val s = 0.85f + 0.15f * cardProgress
                    scaleX = s
                    scaleY = s
                    alpha = cardProgress
                }
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = if (youWon) "دور رو بردید! 🎉" else "دور رو باختید",
                style = MaterialTheme.typography.headlineMedium,
                color = if (youWon) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(12.dp))
            Text(
                text = "دست‌های برده: ${result.tricksWon.getOrElse(0) { 0 }} - ${result.tricksWon.getOrElse(1) { 0 }}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "دور بعدی به‌زودی شروع می‌شود...",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun MatchOverOverlay(
    result: com.hokm.platform.domain.MatchResult,
    yourTeam: Int,
    yourSeat: Int,
    onLeave: () -> Unit,
) {
    val youWon = result.winningTeam == yourTeam
    // تغییر امتیازی که مخصوص همین بازیکنه (اگه بازی RANKED نبوده، rankChanges اصلاً null هست).
    val yourRankChange = result.rankChanges?.find { it.seat == yourSeat }
    // پاداش سکه‌ای که خودِ این بازیکن گرفته (فاز ۱۰) - برای همه‌ی mode ها پر می‌شه.
    val yourCoinReward = result.coinRewards.find { it.seat == yourSeat }

    // همون الگوی ورودِ RoundOverOverlay: کارت نتیجه با فید + کمی جابه‌جایی از پایین + مقیاس
    // وارد می‌شه - قبلاً این overlay هم بدون هیچ انیمیشنی یهو ظاهر می‌شد.
    var entered by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { entered = true }
    val cardProgress by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(300, easing = androidx.compose.animation.core.EaseOutBack),
        label = "matchOverEntry",
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.75f)),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .graphicsLayer {
                    translationY = (1f - cardProgress) * 40.dp.toPx()
                    val s = 0.85f + 0.15f * cardProgress
                    scaleX = s
                    scaleY = s
                    alpha = cardProgress
                }
                .clip(RoundedCornerShape(20.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = if (youWon) "🏆 بازی رو بردید!" else "بازی رو باختید",
                style = MaterialTheme.typography.headlineLarge,
                color = if (youWon) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = "ست‌های برده: ${result.setsWon.getOrElse(0) { 0 }} - ${result.setsWon.getOrElse(1) { 0 }}",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )

            if (yourCoinReward != null) {
                Spacer(modifier = Modifier.height(16.dp))
                CoinRewardCard(yourCoinReward)
            }

            if (yourRankChange != null) {
                Spacer(modifier = Modifier.height(16.dp))
                RankChangeCard(yourRankChange)
            }

            Spacer(modifier = Modifier.height(24.dp))
            androidx.compose.material3.Button(onClick = onLeave) {
                Text(text = "بازگشت به منو")
            }
        }
    }
}

/** نمایش پاداش سکه‌ی پایان بازی - فاز ۱۰. برای همه‌ی mode ها نشون داده می‌شه (RANKED/CASUAL/PRIVATE/AI). */
@Composable
private fun CoinRewardCard(reward: com.hokm.platform.domain.CoinReward) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(14.dp))
            .background(com.hokm.platform.ui.theme.Yellow400.copy(alpha = 0.14f))
            .padding(vertical = 12.dp, horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = androidx.compose.material.icons.Icons.Filled.MonetizationOn,
            contentDescription = null,
            tint = com.hokm.platform.ui.theme.Yellow400,
            modifier = Modifier.size(22.dp),
        )
        Spacer(modifier = Modifier.width(10.dp))
        Text(
            text = "+${reward.coinAwarded} سکه",
            style = MaterialTheme.typography.titleMedium,
            color = com.hokm.platform.ui.theme.Yellow400,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = "(موجودی: ${reward.coinBalance})",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** نمایش تغییر امتیاز ELO و لیگ بعد از یک بازی RANKED - فقط وقتی rankChanges موجوده. */
@Composable
private fun RankChangeCard(change: com.hokm.platform.domain.RankChange) {
    val eloColor = when {
        change.eloChange > 0 -> com.hokm.platform.ui.theme.Green400
        change.eloChange < 0 -> com.hokm.platform.ui.theme.Red400
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    val eloText = if (change.eloChange >= 0) "+${change.eloChange}" else "${change.eloChange}"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
            .padding(vertical = 14.dp, horizontal = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "${change.eloBefore} ← ${change.eloAfter}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.width(10.dp))
            Text(
                text = eloText,
                style = MaterialTheme.typography.titleMedium,
                color = eloColor,
                fontWeight = FontWeight.Bold,
            )
        }

        if (change.didPromote || change.didDemote) {
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = if (change.didPromote) {
                    "🎉 ارتقا به لیگ ${change.tierAfter.displayName}"
                } else {
                    "افت به لیگ ${change.tierAfter.displayName}"
                },
                style = MaterialTheme.typography.bodySmall,
                color = if (change.didPromote) change.tierAfter.color else MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.SemiBold,
            )
        } else {
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "لیگ ${change.tierAfter.displayName}",
                style = MaterialTheme.typography.bodySmall,
                color = change.tierAfter.color,
            )
        }
    }
}