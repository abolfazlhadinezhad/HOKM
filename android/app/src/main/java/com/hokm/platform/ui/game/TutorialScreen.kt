package com.hokm.platform.ui.game

import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.layout.weight
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.Suit

// کدهای خطای مخصوص آموزش (طبق phase15-frontend-guide.md) - «فاجعه» نیستن، فقط
// یعنی UI اجازه داده یک اکشن نامعتبر بره؛ به‌جای modal خطای عمومی همینا رو
// به‌صورت hint داخلی نشون می‌دیم. چون errors سمت SocketManager فقط پیام رو
// (بدون کد) امیت می‌کنه، عملاً هر خطایی که وسط آموزش برسه از همین مسیر میاد -
// این لیست فقط برای مستندسازی/خوانایی نگه داشته شده.

@Composable
fun TutorialScreen(
    onExitTutorial: () -> Unit,
    onStartRealGame: () -> Unit,
    viewModel: TutorialViewModel = viewModel(),
) {
    val tutorialState by viewModel.tutorialState.collectAsState()
    var collectingToward by remember { mutableStateOf<Int?>(null) }
    var inlineHint by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        viewModel.startTutorial()
    }

    DisposableEffect(Unit) {
        onDispose { viewModel.exitTutorial() }
    }

    LaunchedEffect(Unit) {
        viewModel.cardPlayed.collect { event ->
            if (event.trickComplete && event.trickWinningSeat != null) {
                collectingToward = event.trickWinningSeat
                kotlinx.coroutines.delay(420)
                collectingToward = null
            }
        }
    }

    LaunchedEffect(Unit) {
        viewModel.errorMessage.collect { message ->
            inlineHint = message
            kotlinx.coroutines.delay(2600)
            inlineHint = null
        }
    }

    val state = tutorialState
    val base = state?.base
    val tutorial = state?.tutorial
    val stepName = tutorial?.stepName

    // کاربر همیشه seat 0 هست (طبق قرارداد فاز ۱۵).
    fun relativeSeatOf(seat: Int): Int = ((seat - 0) + 4) % 4
    fun opponentLabel(seat: Int) = "بازیکن ${seat + 1}"

    val isWaitingForUser = tutorial?.isWaitingForUser == true

    FeltTableBackground(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            TutorialHeaderBar(
                hokmSuit = base?.hokmSuit,
                scoreState = base?.scoreState,
                onExit = onExitTutorial,
            )

            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                val topSeatView = base?.seats?.firstOrNull { relativeSeatOf(it.seat) == 2 }
                OpponentPod(
                    seatLabel = ((topSeatView?.seat ?: 2) + 1).toString(),
                    username = opponentLabel(topSeatView?.seat ?: 2),
                    cardCount = topSeatView?.cardCount ?: 0,
                    isHakem = topSeatView?.isHakem == true,
                    isBot = true,
                    isTurn = base?.turnSeat == topSeatView?.seat && base?.phase == "PLAYING",
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = 8.dp),
                )

                val leftSeatView = base?.seats?.firstOrNull { relativeSeatOf(it.seat) == 3 }
                OpponentPod(
                    seatLabel = ((leftSeatView?.seat ?: 3) + 1).toString(),
                    username = opponentLabel(leftSeatView?.seat ?: 3),
                    cardCount = leftSeatView?.cardCount ?: 0,
                    isHakem = leftSeatView?.isHakem == true,
                    isBot = true,
                    isTurn = base?.turnSeat == leftSeatView?.seat && base?.phase == "PLAYING",
                    horizontal = true,
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .padding(start = 8.dp),
                )

                val rightSeatView = base?.seats?.firstOrNull { relativeSeatOf(it.seat) == 1 }
                OpponentPod(
                    seatLabel = ((rightSeatView?.seat ?: 1) + 1).toString(),
                    username = opponentLabel(rightSeatView?.seat ?: 1),
                    cardCount = rightSeatView?.cardCount ?: 0,
                    isHakem = rightSeatView?.isHakem == true,
                    isBot = true,
                    isTurn = base?.turnSeat == rightSeatView?.seat && base?.phase == "PLAYING",
                    horizontal = true,
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .padding(end = 8.dp),
                )

                Box(modifier = Modifier.align(Alignment.Center)) {
                    if (base?.currentTrick.isNullOrEmpty() && collectingToward == null) {
                        EmptyTrickHint()
                    }
                    TrickArea(
                        cards = base?.currentTrick ?: emptyList(),
                        relativeSeatOf = ::relativeSeatOf,
                        collectingToward = collectingToward,
                    )
                }

                if (isWaitingForUser && stepName == "PLAYING_TRICK") {
                    Text(
                        text = "نوبت شماست",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.secondary,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 130.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.Black.copy(alpha = 0.35f))
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                    )
                }

                AnimatedVisibility(
                    visible = inlineHint != null,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 170.dp),
                    enter = fadeIn() + slideInVertically(animationSpec = tween(200)) { it / 2 },
                    exit = fadeOut() + slideOutVertically(animationSpec = tween(200)) { it / 2 },
                ) {
                    Text(
                        text = inlineHint ?: "",
                        color = Color.White,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.error.copy(alpha = 0.9f))
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }

            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                if (stepName == "CHOOSE_HOKM") {
                    TutorialHokmSelectionRow(onChooseHokm = { suit -> viewModel.chooseHokm(suit) })
                    Spacer(modifier = Modifier.height(8.dp))
                }

                // دست کاربر فقط بعد از انتخاب حکم پر می‌شه (دقیقاً مثل بازی واقعی) -
                // در HAKEM_INTRO هنوز hand خالیه.
                val hand = base?.hand ?: emptyList()
                PlayerHandArc(
                    cards = hand,
                    playableIds = hand.map { it.id }.toSet(),
                    isMyTurn = isWaitingForUser && stepName == "PLAYING_TRICK",
                    onCardClick = { cardId -> viewModel.playCard(cardId) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(110.dp),
                )

                Spacer(modifier = Modifier.height(4.dp))
            }

            // نوار راهنمای مرحله‌ای - همیشه پیام فعلی رو نشون می‌ده، خودکار با
            // tutorialState آپدیت می‌شه.
            TutorialGuideBar(
                message = tutorial?.message,
                stepName = stepName,
                onNextStep = { viewModel.nextStep() },
                onExitTutorial = onExitTutorial,
            )
        }

        if (stepName == "FINISHED") {
            TutorialFinishedOverlay(
                message = tutorial?.message,
                onStartRealGame = onStartRealGame,
                onExit = onExitTutorial,
            )
        }
    }
}

@Composable
private fun TutorialHeaderBar(
    hokmSuit: String?,
    scoreState: com.hokm.platform.domain.ScoreState?,
    onExit: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.Black.copy(alpha = 0.25f))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        IconButton(onClick = onExit) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = "خروج از آموزش",
                tint = MaterialTheme.colorScheme.error,
            )
        }

        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = "آموزش حکم ۴ نفره",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.primary,
            )
            scoreState?.let { score ->
                Spacer(modifier = Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TutorialTrickCountBadge(
                        label = "تیم ما",
                        count = score.tricksWon.getOrElse(0) { 0 },
                        color = com.hokm.platform.ui.theme.Green500,
                    )
                    TutorialTrickCountBadge(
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

@Composable
private fun TutorialTrickCountBadge(label: String, count: Int, color: Color) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(color.copy(alpha = 0.18f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = color)
        Spacer(modifier = Modifier.width(6.dp))
        Text(
            text = "$count",
            style = MaterialTheme.typography.titleMedium,
            color = color,
            fontWeight = FontWeight.ExtraBold,
        )
    }
}

@Composable
private fun TutorialHokmSelectionRow(onChooseHokm: (String) -> Unit) {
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
                // سرور خودش enforce می‌کنه (فقط پیک قبول می‌شه)، ولی برای تجربه‌ی
                // بهتر بقیه‌ی خال‌ها رو کم‌رنگ نشون می‌دیم - طبق راهنمای فاز ۱۵.
                val isCorrect = suit == Suit.SPADES
                Box(
                    modifier = Modifier
                        .size(56.dp, 44.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.White.copy(alpha = if (isCorrect) 1f else 0.35f))
                        .clickable { onChooseHokm(suit.name) },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(text = suit.symbol, color = color, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun TutorialGuideBar(
    message: String?,
    stepName: String?,
    onNextStep: () -> Unit,
    onExitTutorial: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.Black.copy(alpha = 0.4f))
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (!message.isNullOrBlank()) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onBackground,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(8.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (stepName == "HAKEM_INTRO") {
                Button(onClick = onNextStep) {
                    Text(text = "مرحله‌ی بعد")
                }
            }
            if (stepName != "FINISHED") {
                TextButton(onClick = onExitTutorial) {
                    Text(text = "رد کردن آموزش", style = MaterialTheme.typography.labelSmall)
                }
            }
        }
    }
}

@Composable
private fun TutorialFinishedOverlay(
    message: String?,
    onStartRealGame: () -> Unit,
    onExit: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.7f)),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = "آموزش تموم شد! 🎉",
                style = MaterialTheme.typography.headlineMedium,
                color = com.hokm.platform.ui.theme.Green400,
                textAlign = TextAlign.Center,
            )
            if (!message.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                )
            }
            Spacer(modifier = Modifier.height(24.dp))
            Button(onClick = onStartRealGame) {
                Text(text = "شروع بازی واقعی")
            }
            Spacer(modifier = Modifier.height(8.dp))
            TextButton(onClick = onExit) {
                Text(text = "برگشت به منو")
            }
        }
    }
}
