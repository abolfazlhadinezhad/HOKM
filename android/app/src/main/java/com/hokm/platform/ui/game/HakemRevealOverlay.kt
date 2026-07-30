package com.hokm.platform.ui.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.hokm.platform.domain.TrickCard

// فاصله‌ی زمانی بین رو شدن هر کارت - هرچه کمتر، پخش سریع‌تر
private const val REVEAL_STEP_MS = 380L

// بعد از رو شدن آس، چقدر بمونیم روی صفحه (افکت "حاکم شد") قبل از بسته شدن overlay
private const val HAKEM_HOLD_MS = 1100L

private val REVEAL_CARD_WIDTH = 50.dp
private val REVEAL_CARD_HEIGHT = 72.dp
private val REVEAL_AREA_SIZE = 210.dp

/**
 * Overlay که بعد از game:started (وقتی revealSequence خالی نباشه)، پخش تکیِ
 * سرور رو - چرخشی و یکی‌یکی بین ۴ صندلی - انیمیت می‌کنه؛ معادل
 * HakemRevealOverlay.jsx سمت وب. هر کارتی که رو می‌شه سر جای صندلی خودش
 * می‌مونه تا کارت بعدی بیاد؛ آخرین کارت (آس) با هایلایت زرد مشخص می‌شه.
 *
 * @param relativeSeatOf تبدیل seat مطلق به موقعیت نسبی (0=خودت..3=چپ) - هم‌قرارداد با TrickArea
 * @param seatLabel برای متن «فلانی حاکم شد» - معمولاً از roomState/gameState یوزرنیم رو resolve می‌کنه
 * @param onDone وقتی کل سکانس (شامل مکث پایانی) تموم شد صدا زده می‌شه
 */
@Composable
fun HakemRevealOverlay(
    revealSequence: List<TrickCard>,
    hakemSeat: Int,
    relativeSeatOf: (Int) -> Int,
    seatLabel: (Int) -> String,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (revealSequence.isEmpty()) {
        LaunchedEffect(Unit) { onDone() }
        return
    }

    var visibleCount by remember(revealSequence) { mutableIntStateOf(0) }
    var showHakemBanner by remember(revealSequence) { mutableStateOf(false) }

    LaunchedEffect(revealSequence) {
        visibleCount = 0
        showHakemBanner = false
        for (i in revealSequence.indices) {
            kotlinx.coroutines.delay(if (i == 0) 0L else REVEAL_STEP_MS)
            visibleCount = i + 1
        }
        showHakemBanner = true
        kotlinx.coroutines.delay(HAKEM_HOLD_MS)
        onDone()
    }

    val visibleCards by remember(revealSequence) {
        derivedStateOf { revealSequence.take(visibleCount) }
    }

    Box(
        modifier = modifier.size(REVEAL_AREA_SIZE),
        contentAlignment = Alignment.Center,
    ) {
        visibleCards.forEachIndexed { i, entry ->
            key(entry.card.id) {
                val isHakemCard = i == visibleCount - 1 && entry.seat == hakemSeat && entry.card.rank == "A"
                RevealedCard(
                    card = entry.card,
                    relativeSeat = relativeSeatOf(entry.seat),
                    isHakemCard = isHakemCard,
                )
            }
        }

        AnimatedVisibility(
            visible = showHakemBanner,
            enter = fadeIn(animationSpec = tween(200)),
            exit = fadeOut(animationSpec = tween(150)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 4.dp),
        ) {
            Box(
                modifier = Modifier
                    .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            ) {
                Text(
                    text = "🂡 ${seatLabel(hakemSeat)} حاکم شد!",
                    color = com.hokm.platform.ui.theme.Yellow400,
                    fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
    }
}

@Composable
private fun RevealedCard(
    card: com.hokm.platform.domain.Card,
    relativeSeat: Int,
    isHakemCard: Boolean,
) {
    // 0=خودت(پایین), 1=راست, 2=بالا, 3=چپ - دقیقاً هم‌قرارداد با TrickArea
    val restDistance = (REVEAL_CARD_HEIGHT / 2) + 26.dp
    val (restXDp, restYDp) = when (relativeSeat) {
        0 -> 0.dp to restDistance
        1 -> restDistance to 0.dp
        2 -> 0.dp to -restDistance
        3 -> -restDistance to 0.dp
        else -> 0.dp to 0.dp
    }

    var thrown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { thrown = true }

    val scale = if (isHakemCard) 1.18f else 1f
    val progress by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (thrown) 1f else 0f,
        animationSpec = tween(320, easing = androidx.compose.animation.core.EaseOutBack),
        label = "hakemRevealCard",
    )

    val cardModifier = if (isHakemCard) {
        Modifier.shadow(
            elevation = 18.dp,
            shape = RoundedCornerShape(8.dp),
            clip = false,
            ambientColor = com.hokm.platform.ui.theme.Yellow400.copy(alpha = 0.9f),
            spotColor = com.hokm.platform.ui.theme.Yellow400.copy(alpha = 0.9f),
        )
    } else {
        Modifier
    }

    // همون افکت چرخش-حین-پرواز TrickArea اینجا هم اضافه شد تا پخش کارت تعیین‌حاکم با
    // بقیه‌ی جاهایی که کارت روی میز پرت می‌شه یکدست به‌نظر برسه - قبلاً فقط جابه‌جایی
    // مستقیم بدون چرخش داشت.
    val flightSpin = (1f - progress) * 180f * (if (relativeSeat % 2 == 0) 1f else -1f)

    Box(
        modifier = cardModifier.graphicsLayer {
            translationX = restXDp.toPx() * progress
            translationY = restYDp.toPx() * progress
            rotationZ = flightSpin
            val currentScale = 0.6f + (scale - 0.6f) * progress
            scaleX = currentScale
            scaleY = currentScale
            alpha = progress
        },
    ) {
        PlayingCardView(card = card, width = REVEAL_CARD_WIDTH, height = REVEAL_CARD_HEIGHT, elevated = true)
    }
}
