package com.hokm.platform.ui.game

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseOutBack
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import com.hokm.platform.domain.Card
import com.hokm.platform.domain.TrickCard

/**
 * ناحیه‌ی وسط میز جایی که کارت‌های دست جاری (trick) نمایش داده می‌شن.
 * هر کارت از سمت صندلی بازیکنش (پایین/راست/بالا/چپ) به مرکز "پرت" می‌شه - انیمیشن ریختن کارت.
 * وقتی برنده مشخص می‌شه (trickWinnerSeat != null)، همه‌ی کارت‌ها با هم به سمت صندلی برنده جمع می‌شن.
 *
 * @param relativeSeatOf تابعی که seat مطلق رو به موقعیت نسبی (0=پایین/خودت..3) تبدیل می‌کنه
 */
@Composable
fun TrickArea(
    cards: List<TrickCard>,
    relativeSeatOf: (Int) -> Int,
    collectingToward: Int?,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(TRICK_AREA_SIZE, TRICK_AREA_SIZE),
        contentAlignment = Alignment.Center,
    ) {
        cards.forEach { trickCard ->
            key(trickCard.card.id) {
                AnimatedTrickCard(
                    card = trickCard.card,
                    relativeSeat = relativeSeatOf(trickCard.seat),
                    collectingTowardRelativeSeat = collectingToward?.let { relativeSeatOf(it) },
                )
            }
        }
    }
}

// اندازه‌ی کارت‌های وسط میز و ابعاد کلی ناحیه‌ی trick - همه بر حسب dp واقعی (نه px خام)
// تا محاسبه‌ی فاصله‌ها مستقل از تراکم پیکسل صفحه درست باشه.
private val TRICK_CARD_WIDTH = 52.dp
private val TRICK_CARD_HEIGHT = 74.dp
private val TRICK_AREA_SIZE = 210.dp

/**
 * موقعیت شروع هر کارت بر اساس صندلی نسبی‌ش (خودت/راست/روبه‌رو/چپ) و انیمیشن ورودش به مرکز.
 * وقتی collectingTowardRelativeSeat ست بشه، کارت به‌جای ماندن در مرکز به سمت اون صندلی می‌ره و محو می‌شه
 * (شبیه‌سازی جمع‌کردن دست‌برده‌شده توسط برنده).
 */
@Composable
private fun AnimatedTrickCard(
    card: Card,
    relativeSeat: Int,
    collectingTowardRelativeSeat: Int?,
) {
    // آفست شروع بر اساس این‌که کارت از کدوم صندلی پرتاب شده (پایین=خودت، ۱=راست، ۲=بالا، ۳=چپ)
    val startOffsetDp = offsetForRelativeSeat(relativeSeat, distance = 100.dp)
    // فاصله‌ی استراحت هر کارت از مرکز: باید حداقل نصفِ (عرض یا ارتفاع کارت) + یک حاشیه باشه
    // تا ۴ کارتی که در ۴ جهت مختلف (بالا/پایین/چپ/راست) می‌شینن، کاملاً از هم جدا بمونن و
    // هیچ‌کدوم روی دیگری نیفته - قبلاً این فاصله فقط ۴۶ پیکسل خام بود (نه dp) که عملاً
    // باعث می‌شد کارت‌های مقابل هم تقریباً کامل روی هم بیفتن.
    val restDistance = (TRICK_CARD_HEIGHT / 2) + 20.dp
    val restOffsetDp = offsetForRelativeSeat(relativeSeat, distance = restDistance)

    val progress = remember { Animatable(0f) }
    val collectAnim by animateFloatAsState(
        targetValue = if (collectingTowardRelativeSeat != null) 1f else 0f,
        animationSpec = tween(380, easing = FastOutSlowInEasing),
        label = "collectTrick",
    )

    LaunchedEffect(card.id) {
        progress.snapTo(0f)
        progress.animateTo(1f, animationSpec = tween(320, easing = EaseOutBack))
    }

    val startOffset = startOffsetDp.first.value to startOffsetDp.second.value
    val restOffset = restOffsetDp.first.value to restOffsetDp.second.value

    val dropX = startOffset.first + (restOffset.first - startOffset.first) * progress.value
    val dropY = startOffset.second + (restOffset.second - startOffset.second) * progress.value

    val collectTargetOffsetDp = collectingTowardRelativeSeat?.let { offsetForRelativeSeat(it, distance = 150.dp) }
    val collectTargetOffset = collectTargetOffsetDp?.let { it.first.value to it.second.value }
    val finalXDp = if (collectTargetOffset != null) dropX + (collectTargetOffset.first - dropX) * collectAnim else dropX
    val finalYDp = if (collectTargetOffset != null) dropY + (collectTargetOffset.second - dropY) * collectAnim else dropY

    Box(
        modifier = Modifier.graphicsLayer {
            translationX = finalXDp.dp.toPx()
            translationY = finalYDp.dp.toPx()
            rotationZ = rotationForRelativeSeat(relativeSeat)
            scaleX = 1f - 0.3f * collectAnim
            scaleY = 1f - 0.3f * collectAnim
            alpha = (0.4f + 0.6f * progress.value) * (1f - collectAnim)
        },
    ) {
        PlayingCardView(card = card, width = TRICK_CARD_WIDTH, height = TRICK_CARD_HEIGHT, elevated = true)
    }
}

private fun offsetForRelativeSeat(relativeSeat: Int, distance: androidx.compose.ui.unit.Dp): Pair<androidx.compose.ui.unit.Dp, androidx.compose.ui.unit.Dp> {
    // 0=پایین(خودت), 1=راست, 2=بالا, 3=چپ
    val zero = 0.dp
    return when (relativeSeat) {
        0 -> zero to distance
        1 -> distance to zero
        2 -> zero to -distance
        3 -> -distance to zero
        else -> zero to zero
    }
}

private fun rotationForRelativeSeat(relativeSeat: Int): Float = when (relativeSeat) {
    0 -> 0f
    1 -> 8f
    2 -> -3f
    3 -> -8f
    else -> 0f
}

/**
 * دست بازیکن به شکل یک فن قوسی در پایین صفحه - هر کارت کمی چرخیده و بر اساس فاصله از مرکز
 * کمی بالاتر/پایین‌تره تا حس نگه‌داشتن واقعی یک دسته کارت در دست رو بده.
 * کارت‌های غیرقابل‌بازی (طبق قانون فالو) کم‌رنگ و غیرقابل‌لمس می‌شن.
 */
@Composable
fun PlayerHandArc(
    cards: List<Card>,
    playableIds: Set<String>,
    isMyTurn: Boolean,
    onCardClick: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val cardWidth = 56.dp
    val cardHeight = 80.dp
    // حداقل بخشی از هر کارت که باید بیرون از کارت بعدی بمونه. باید حداقل به‌اندازه‌ی
    // عرض مارکر گوشه‌ی بالا-چپ (عدد+خال) باشه وگرنه حتی مارکر گوشه‌ای هم زیر کارت
    // بعدی می‌ره. با مارکر گوشه‌ای فعلی (~30% عرض کارت + پدینگ)، ۲۶dp این فضا رو تضمین می‌کنه.
    val minVisibleSlice = 26.dp
    val scrollState = rememberScrollState()

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize(),
        contentAlignment = Alignment.BottomCenter,
    ) {
        val count = cards.size
        val availableWidth = maxWidth
        // فاصله‌ی بین کارت‌ها: تا وقتی با کم‌کردنش هنوز minVisibleSlice رعایت می‌شه، با فضای
        // موجود جا میشه (کارت‌ها فشرده‌تر). اگه با ۱۳ کارت حتی minVisibleSlice هم در عرض
        // صفحه جا نشه (مثلاً گوشی خیلی کوچیک)، دیگه بیشتر از این فشرده نمی‌کنیم - در عوض
        // دست از عرض صفحه بلندتر می‌شه و با اسکرول افقی قابل‌مشاهده‌ست (پایین‌تر).
        val overlap = if (count > 1) {
            val fitOverlap = (availableWidth - cardWidth) / (count - 1)
            if (fitOverlap < minVisibleSlice) minVisibleSlice else fitOverlap.coerceAtMost(cardWidth * 0.7f)
        } else {
            0.dp
        }
        val totalWidth = cardWidth + overlap * (count - 1).coerceAtLeast(0)
        val overflowsScreen = totalWidth > availableWidth

        Box(
            modifier = Modifier
                .widthIn(max = availableWidth)
                .then(
                    if (overflowsScreen) {
                        Modifier.horizontalScroll(scrollState)
                    } else {
                        Modifier
                    }
                ),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(width = totalWidth.coerceAtLeast(cardWidth), height = cardHeight + 24.dp),
            ) {
                cards.forEachIndexed { index, card ->
                    key(card.id) {
                        val centerIndex = (count - 1) / 2f
                        val distFromCenter = index - centerIndex
                        val maxAngle = (count.coerceAtMost(13) * 2.2f).coerceAtMost(26f)
                        val angle = if (count > 1) (distFromCenter / centerIndex.coerceAtLeast(0.01f)) * (maxAngle / 2f) else 0f
                        val arcLift = -(kotlin.math.abs(distFromCenter) * 2f).coerceAtMost(14f)

                        val playable = card.id in playableIds && isMyTurn
                        val xOffset: androidx.compose.ui.unit.Dp = overlap * index

                        var pressed by remember { mutableStateOf(false) }
                        val liftPx by animateFloatAsState(
                            targetValue = if (pressed) -18f else 0f,
                            animationSpec = tween(120),
                            label = "cardLift",
                        )

                        PlayingCardView(
                            card = card,
                            width = cardWidth,
                            height = cardHeight,
                            enabled = playable,
                            dimmed = !playable,
                            elevated = playable,
                            rotationDeg = angle,
                            translateYForArc = arcLift.dp,
                            modifier = Modifier
                                .graphicsLayer {
                                    translationX = xOffset.toPx()
                                    translationY = liftPx
                                },
                            onClick = if (playable) {
                                {
                                    pressed = true
                                    onCardClick(card.id)
                                }
                            } else null,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun EmptyTrickHint() {
    Text(
        text = "هنوز کارتی بازی نشده",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}