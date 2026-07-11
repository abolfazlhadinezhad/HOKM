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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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

@Composable
fun GameScreen(
    roomId: String,
    onLeaveGame: () -> Unit,
    viewModel: GameViewModel = viewModel(),
) {
    val gameState by viewModel.gameState.collectAsState()
    var collectingToward by remember { mutableStateOf<Int?>(null) }
    var transientError by remember { mutableStateOf<String?>(null) }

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

    LaunchedEffect(Unit) {
        viewModel.errorMessage.collect { message ->
            transientError = message
            kotlinx.coroutines.delay(2200)
            transientError = null
        }
    }

    val state = gameState
    val yourSeat = state?.yourSeat ?: -1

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

                // وسط میز: کارت‌های دست جاری
                Box(modifier = Modifier.align(Alignment.Center)) {
                    if (state?.currentTrick.isNullOrEmpty() && collectingToward == null) {
                        EmptyTrickHint()
                    }
                    TrickArea(
                        cards = state?.currentTrick ?: emptyList(),
                        relativeSeatOf = ::relativeSeatOf,
                        collectingToward = collectingToward,
                    )
                }

                // بج نوبت شما، پایین‌تر از مرکز
                if (state?.isMyTurn == true) {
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

        // پوشش پایان دور - سرور خودش با game:state بعدی این رو کنار می‌ذاره (شروع دور جدید)
        state?.roundResult?.let { result ->
            RoundOverOverlay(result = result, yourTeam = state.yourTeam)
        }
    }
}

@Composable
private fun GameHeaderBar(
    phase: String?,
    hokmSuit: String?,
    scoreState: com.hokm.platform.domain.ScoreState?,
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
            scoreState?.let { score ->
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(
                        text = "تیم ما: ${score.tricksWon.getOrElse(0) { 0 }}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Text(
                        text = "تیم حریف: ${score.tricksWon.getOrElse(1) { 0 }}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onBackground,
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
    result: com.hokm.platform.domain.RoundResult,
    yourTeam: Int,
) {
    val youWon = result.winningTeam == yourTeam
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.6f)),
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
        }
    }
}