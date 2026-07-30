package com.hokm.platform.ui.game

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseOutBack
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.hokm.platform.domain.Card
import com.hokm.platform.domain.TrickCard

// افکت فنری (overshoot) هم برای پخش دست (deal-in) و هم برای پرتاب کارتِ بازی‌شده به سمت
// TrickArea استفاده می‌شه - معادل cubic-bezier با overshoot سمت وب (مثلاً (.34,1.56,.64,1)).
private val OvershootEasing = CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)

// تأخیر بین ظاهر شدن هر کارت حین پخش دست - دقیقاً هم‌ارز نسخه‌ی وب (۵۵ میلی‌ثانیه).
private const val DEAL_STAGGER_MS = 55
private const val DEAL_DURATION_MS = 360

// مدت پرتاب کوتاه کارت به سمت بالا وقتی زده می‌شه، قبل از حذف از دست - هم‌ارز نسخه‌ی وب (۱۹۰ms).
private const val PLAY_TOSS_MS = 190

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
        // قبلاً ۳۸۰ میلی‌ثانیه بود؛ کمی کندتر شد تا جمع‌شدن نرم‌تر و کمتر ناگهانی به‌نظر بیاد،
        // هم‌سو با نسخه‌ی وب که علاوه‌بر نرم‌تر شدن، چرخش بیشتری هم به این مرحله اضافه کرد.
        animationSpec = tween(460, easing = FastOutSlowInEasing),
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

    // چرخش اضافیِ حین پرواز: کارت هنگام افتادن روی میز (progress: ۰→۱) یک چرخش اضافه
    // می‌خوره که هرچه progress به ۱ نزدیک‌تر می‌شه محو می‌شه و کارت روی چرخش نهاییِ
    // صندلی‌ش (rotationForRelativeSeat) می‌شینه - به‌جای جابه‌جاییِ صرفاً مستقیم قبلی.
    // موقع جمع‌کردن (collectAnim: ۰→۱) هم یک چرخش بیشتر و نرم‌تر به سمت صندلی برنده اضافه می‌شه.
    val flightSpin = (1f - progress.value) * 200f * (if (relativeSeat % 2 == 0) 1f else -1f)
    val collectSpin = collectAnim * 260f * (if (relativeSeat % 2 == 0) -1f else 1f)

    Box(
        modifier = Modifier.graphicsLayer {
            translationX = finalXDp.dp.toPx()
            translationY = finalYDp.dp.toPx()
            rotationZ = rotationForRelativeSeat(relativeSeat) + flightSpin + collectSpin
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
 *
 * دو انیمیشن اضافه شده تا با نسخه‌ی وب یکی باشه:
 * - پخش دست (deal-in): وقتی یک کارت *جدید* (id ندیده‌شده) وارد دست می‌شه (شروع دور)، از پایین
 *   میز با تأخیر پلکانی و افکت فنری (overshoot) میاد سر جاش، به‌جای این‌که یهو ظاهر بشه.
 * - زدن کارت (play-toss): با کلیک، کارت فوراً از دست حذف نمی‌شه - یه پرتاب کوتاه به بالا با
 *   بزرگ‌شدن و محو شدن انجام می‌ده، و فقط *بعد* از تمومِ اون پرتاب onCardClick واقعی (که کارت
 *   رو به سرور می‌فرسته و از state حذفش می‌کنه) صدا زده می‌شه.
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

    // شناسه‌ی کارت‌هایی که قبلاً حداقل یک‌بار دیده شدن - کارتی که id ش اینجا نیست یعنی
    // "تازه به دست اومده" (یا شروع دورِ جدیده، یا به‌ندرت به‌خاطر sync سرور)، پس باید
    // انیمیشن پخش (deal-in) بخوره؛ کارتی که از قبل بوده نباید هر recomposition دوباره پخش بشه.
    var seenCardIds by remember { mutableStateOf(setOf<String>()) }
    val currentIds = cards.map { it.id }.toSet()
    val newlyDealtIds = remember(currentIds) { currentIds - seenCardIds }
    // ثبت این‌که این دسته از id ها "دیده شدن" - در LaunchedEffect انجام می‌شه (نه مستقیم
    // حین محاسبه‌ی remember بالا) چون این یک side-effect واقعیه و باید بعد از کامپوز شدنِ
    // همین فریم اجرا بشه، نه حین خودِ محاسبه.
    LaunchedEffect(currentIds) {
        seenCardIds = seenCardIds + currentIds
    }
    // اگه کل دست عوض شده (دور جدید - همه‌ی کارت‌های قبلی رفتن و ۱۳ تای جدید اومدن)،
    // همه رو "تازه" در نظر بگیر تا فن کامل با تأخیر پلکانی پخش بشه.
    val isFreshDeal = cards.isNotEmpty() && cards.size >= 10 && newlyDealtIds.size == cards.size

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

                        HandCard(
                            card = card,
                            index = index,
                            xOffset = overlap * index,
                            rotationDeg = angle,
                            arcLiftDp = arcLift.dp,
                            width = cardWidth,
                            height = cardHeight,
                            playable = playable,
                            playDealIn = isFreshDeal,
                            onCardClick = onCardClick,
                        )
                    }
                }
            }
        }
    }
}

/**
 * یک کارت داخل فن دست، شامل سه رفتار جدا:
 * ۱) اگه playDealIn باشه، اول با تأخیر پلکانی از پایین میز با افکت فنری میاد سر جاش.
 * ۲) هاور/لمس روی کارت‌های قابل‌بازی: کمی بالا و بزرگ‌تر میاد (قبلاً فقط سایه‌ی بیشتر داشت).
 * ۳) با کلیک، بلافاصله از دست حذف نمی‌شه: یه پرتاب کوتاه رو به بالا با بزرگ‌شدن/محو شدن
 *    اجرا می‌کنه و *بعد* از اون onCardClick واقعی (ارسال به سرور) صدا زده می‌شه.
 */
@Composable
private fun HandCard(
    card: Card,
    index: Int,
    xOffset: androidx.compose.ui.unit.Dp,
    rotationDeg: Float,
    arcLiftDp: androidx.compose.ui.unit.Dp,
    width: androidx.compose.ui.unit.Dp,
    height: androidx.compose.ui.unit.Dp,
    playable: Boolean,
    playDealIn: Boolean,
    onCardClick: (String) -> Unit,
) {
    // پیشرفت پخش دست: ۰ = هنوز پایین میزه/دیده نمی‌شه، ۱ = سر جای خودش تو فن. کارت‌هایی که
    // تازه پخش نمی‌شن (وسط بازی به دست اومدن یا از قبل تو دست بودن) مستقیم روی ۱ می‌مونن.
    val dealProgress = remember { Animatable(if (playDealIn) 0f else 1f) }
    LaunchedEffect(card.id) {
        if (playDealIn) {
            kotlinx.coroutines.delay(index * DEAL_STAGGER_MS.toLong())
            dealProgress.animateTo(1f, animationSpec = tween(DEAL_DURATION_MS, easing = OvershootEasing))
        }
    }

    // پرتاب کوتاه رو به بالا وقتی زده می‌شه - قبل از این‌که کارت واقعاً از state حذف بشه.
    var isBeingPlayed by remember { mutableStateOf(false) }
    val tossProgress by animateFloatAsState(
        targetValue = if (isBeingPlayed) 1f else 0f,
        animationSpec = tween(PLAY_TOSS_MS, easing = FastOutSlowInEasing),
        label = "cardPlayToss",
    )

    // بالا آمدن و کمی بزرگ‌شدن هنگام لمس/فشردن کارت‌های قابل‌بازی - جایگزین حالت قبلی که
    // فقط سایه (elevated) داشت و هیچ جابه‌جایی/بزرگ‌نمایی نداشت.
    var pressed by remember { mutableStateOf(false) }
    val hoverLift by animateFloatAsState(
        targetValue = if (pressed && playable) -18f else 0f,
        animationSpec = tween(120),
        label = "cardHoverLift",
    )
    val hoverScale by animateFloatAsState(
        targetValue = if (pressed && playable) 1.08f else 1f,
        animationSpec = tween(120),
        label = "cardHoverScale",
    )

    PlayingCardView(
        card = card,
        width = width,
        height = height,
        enabled = playable && !isBeingPlayed,
        dimmed = !playable,
        elevated = playable,
        rotationDeg = rotationDeg,
        translateYForArc = arcLiftDp,
        modifier = Modifier
            .graphicsLayer {
                // موقعیت افقی سر جای فن + جابه‌جایی عمودیِ ورود از پایین میز حین پخش دست.
                translationX = xOffset.toPx()
                val dealStartY = 260.dp.toPx()
                translationY = hoverLift + dealStartY * (1f - dealProgress.value) - (90.dp.toPx() * tossProgress)
                alpha = dealProgress.value * (1f - tossProgress)
                val scale = hoverScale * (1f + 0.25f * tossProgress)
                scaleX = scale
                scaleY = scale
            }
            .then(
                // به‌جای onClick ساده، از detectTapGestures استفاده می‌کنیم تا لحظه‌ی
                // "press-in" (انگشت/موس روی کارت پایین اومده ولی هنوز بلند نشده) رو هم
                // بگیریم - همون لحظه‌ست که کارت باید بالا/بزرگ بیاد (معادل :hover سمت وب).
                // اگه tap کامل بشه (press-up داخل همون کارت)، پرتاب رو شروع می‌کنیم.
                if (playable && !isBeingPlayed) {
                    Modifier.pointerInput(card.id) {
                        detectTapGestures(
                            onPress = {
                                pressed = true
                                val released = tryAwaitRelease()
                                pressed = false
                                if (released) {
                                    isBeingPlayed = true
                                }
                            },
                        )
                    }
                } else {
                    Modifier
                }
            ),
    )

    LaunchedEffect(isBeingPlayed) {
        if (isBeingPlayed) {
            kotlinx.coroutines.delay(PLAY_TOSS_MS.toLong())
            onCardClick(card.id)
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