package com.hokm.platform.ui.game

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.Card
import com.hokm.platform.domain.Suit

@Composable
fun GameScreen(
    roomId: String,
    onLeaveGame: () -> Unit,
    viewModel: GameViewModel = viewModel(),
) {
    val gameState by viewModel.gameState.collectAsState()

    LaunchedEffect(roomId) {
        viewModel.connectToGame(roomId)
    }

    DisposableEffect(Unit) {
        onDispose { viewModel.disconnect() }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Phase & Score header
        GameHeader(
            phase = gameState?.phase,
            scoreState = gameState?.scoreState,
            isMyTurn = gameState?.isMyTurn == true,
            yourSeat = gameState?.yourSeat ?: -1,
        )

        Spacer(modifier = Modifier.height(16.dp))

        // Opponent area (simplified - showing seat info)
        OpponentArea(
            seats = gameState?.seats ?: emptyList(),
            yourSeat = gameState?.yourSeat ?: -1,
        )

        Spacer(modifier = Modifier.height(16.dp))

        // Current trick (cards on table)
        CurrentTrickArea(
            cards = gameState?.currentTrick ?: emptyList(),
            yourSeat = gameState?.yourSeat ?: -1,
        )

        Spacer(modifier = Modifier.height(16.dp))

        // Hokm selection buttons (if hakem and in HOKM_SELECTION phase)
        if (gameState?.phase == "HOKM_SELECTION" && gameState?.isHakem == true) {
            HokmSelectionRow(onChooseHokm = { suit -> viewModel.chooseHokm(suit) })
            Spacer(modifier = Modifier.height(16.dp))
        }

        // Player's hand
        Text(
            text = "دست شما",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(8.dp))
        PlayerHand(
            cards = gameState?.hand ?: emptyList(),
            isMyTurn = gameState?.isMyTurn == true,
            onCardClick = { cardId -> viewModel.playCard(cardId) },
        )

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedButton(
            onClick = {
                viewModel.leaveGame()
                onLeaveGame()
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = MaterialTheme.colorScheme.error,
            ),
        ) {
            Text("ترک بازی")
        }
    }
}

@Composable
private fun GameHeader(
    phase: String?,
    scoreState: com.hokm.platform.domain.ScoreState?,
    isMyTurn: Boolean,
    yourSeat: Int,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(12.dp),
    ) {
        // Phase indicator
        Text(
            text = when (phase) {
                "HAKEM_SELECTION" -> "انتخاب حاکم"
                "HOKM_SELECTION" -> "انتخاب خال حکم"
                "PLAYING" -> "مرحله بازی"
                "ROUND_OVER" -> "پایان دور"
                else -> "در انتظار..."
            },
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.primary,
        )

        if (isMyTurn) {
            Text(
                text = "نوبت شما!",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.secondary,
                fontWeight = FontWeight.Bold,
            )
        }

        // Score display
        scoreState?.let { score ->
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(24.dp),
            ) {
                ScoreChip(label = "تیم ۱", value = score.tricksWon.getOrElse(0) { 0 })
                ScoreChip(label = "تیم ۲", value = score.tricksWon.getOrElse(1) { 0 })
                ScoreChip(label = "دست", value = score.tricksPlayed)
            }
        }
    }
}

@Composable
private fun ScoreChip(label: String, value: Int) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text = value.toString(),
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun OpponentArea(
    seats: List<com.hokm.platform.domain.SeatView>,
    yourSeat: Int,
) {
    val opponents = seats.filter { it.seat != yourSeat }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceEvenly,
    ) {
        opponents.forEach { seat ->
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "${seat.seat + 1}",
                        fontSize = 18.sp,
                    )
                }
                Text(
                    text = seat.username ?: "??",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (seat.isHakem) {
                    Text(
                        text = "حاکم",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }
    }
}

@Composable
private fun CurrentTrickArea(
    cards: List<com.hokm.platform.domain.TrickCard>,
    yourSeat: Int,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .height(120.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "روی میز",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(8.dp))
        if (cards.isEmpty()) {
            Text(
                text = "هنوز کارتی بازی نشده",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                cards.forEach { trickCard ->
                    MiniCard(
                        card = trickCard.card,
                        label = "Seat ${trickCard.seat}",
                        isHighlighted = trickCard.seat == yourSeat,
                    )
                }
            }
        }
    }
}

@Composable
private fun MiniCard(card: Card, label: String, isHighlighted: Boolean) {
    val suitColor = when (card.suit) {
        Suit.HEARTS, Suit.DIAMONDS -> Color(0xFFDC2626)
        Suit.SPADES, Suit.CLUBS -> Color(0xFF1E293B)
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 10.sp,
        )
        Box(
            modifier = Modifier
                .size(44.dp, 60.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(if (isHighlighted) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface)
                .border(
                    width = if (isHighlighted) 2.dp else 1.dp,
                    color = if (isHighlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                    shape = RoundedCornerShape(6.dp),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = card.displayRank,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = suitColor,
                )
                Text(
                    text = card.displaySuit,
                    fontSize = 16.sp,
                    color = suitColor,
                )
            }
        }
    }
}

@Composable
private fun PlayerHand(
    cards: List<Card>,
    isMyTurn: Boolean,
    onCardClick: (String) -> Unit,
) {
    LazyRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        items(cards) { card ->
            CardView(
                card = card,
                enabled = isMyTurn,
                onClick = { onCardClick(card.id) },
            )
        }
    }
}

@Composable
private fun CardView(
    card: Card,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val suitColor = when (card.suit) {
        Suit.HEARTS, Suit.DIAMONDS -> Color(0xFFDC2626)
        Suit.SPADES, Suit.CLUBS -> Color(0xFF1E293B)
    }

    Box(
        modifier = Modifier
            .size(52.dp, 76.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(
                width = 2.dp,
                color = if (enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                shape = RoundedCornerShape(8.dp),
            )
            .then(if (enabled) Modifier.clickable(onClick = onClick) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = card.displayRank,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                color = suitColor,
            )
            Text(
                text = card.displaySuit,
                fontSize = 20.sp,
                color = suitColor,
            )
        }
    }
}

@Composable
private fun HokmSelectionRow(onChooseHokm: (String) -> Unit) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "خال حکم را انتخاب کنید:",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                "SPADES" to "\u2660",
                "HEARTS" to "\u2665",
                "DIAMONDS" to "\u2666",
                "CLUBS" to "\u2663",
            ).forEach { (suit, symbol) ->
                Button(
                    onClick = { onChooseHokm(suit) },
                    modifier = Modifier.size(64.dp, 40.dp),
                ) {
                    Text(symbol, fontSize = 20.sp)
                }
            }
        }
    }
}
