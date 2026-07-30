package com.hokm.platform.ui.game

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hokm.platform.domain.Suit

/**
 * پس‌زمینه‌ی میز بازی: بیضی سبز پارچه‌مانند با یک gradient شعاعی که نور مرکزی رو شبیه‌سازی می‌کنه
 * و یک سایه‌ی تیره‌ی دور لبه برای حس عمق (پرسپکتیو ساده‌ی نوری، بدون نیاز به موتور سه‌بعدی واقعی).
 */
@Composable
fun FeltTableBackground(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF0B1220), Color(0xFF0F172A)),
                )
            ),
    ) {
        Box(
            modifier = Modifier
                .align(Alignment.Center)
                .fillMaxSize()
                .padding(horizontal = 8.dp, vertical = 24.dp)
                .clip(RoundedCornerShape(percent = 45))
                .shadow(24.dp, RoundedCornerShape(percent = 45), ambientColor = Color.Black, spotColor = Color.Black)
                .background(
                    Brush.radialGradient(
                        colors = listOf(Color(0xFF1F6E4A), Color(0xFF124A31), Color(0xFF0A2E1E)),
                        radius = 900f,
                    )
                )
                .border(
                    width = 6.dp,
                    color = Color(0xFF3B2415),
                    shape = RoundedCornerShape(percent = 45),
                ),
        )
        content()
    }
}

/**
 * حلقه‌ی نوری ملایم که دور یک صندلی می‌چرخه وقتی نوبت اونه - جلوه‌ی نوری روی میز.
 * قبلاً فقط بین روشن/خاموش (alpha ثابت) فید می‌شد؛ الان وقتی active باشه، مدام بین شدت
 * کم و زیاد می‌تپه (پالس) تا حس زنده‌تری از «نوبتِ در حال انتظار» بده.
 */
@Composable
fun TurnGlow(active: Boolean, modifier: Modifier = Modifier) {
    val alpha by animateFloatAsState(
        targetValue = if (active) 1f else 0f,
        animationSpec = tween(400),
        label = "turnGlowAlpha",
    )

    // پالسِ پیوسته‌ی شدت نور - همیشه در حال اجراست (هزینه‌ی ناچیزی داره) تا وقتی فیدِ
    // بالا کامل به ۱ رسید، پالس از قبل هم‌فاز و آماده باشه و پرش ناگهانی دیده نشه.
    val pulseTransition = rememberInfiniteTransition(label = "turnGlowPulse")
    val pulse by pulseTransition.animateFloat(
        initialValue = 0.7f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(700, easing = androidx.compose.animation.core.FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "turnGlowPulseValue",
    )

    if (alpha > 0f) {
        Box(
            modifier = modifier
                .size(64.dp)
                .graphicsLayer {
                    // خودِ حلقه هم کمی با پالس بزرگ/کوچیک می‌شه، نه فقط شدت رنگش.
                    val pulseScale = 0.92f + 0.08f * pulse
                    scaleX = pulseScale
                    scaleY = pulseScale
                }
                .background(
                    Brush.radialGradient(
                        colors = listOf(
                            MaterialTheme.colorScheme.secondary.copy(alpha = 0.55f * alpha * pulse),
                            Color.Transparent,
                        ),
                    ),
                    shape = CircleShape,
                ),
        )
    }
}

/**
 * پود (کارت اطلاعات) یک حریف: آواتار دایره‌ای، نام، تعداد کارت باقی‌مانده به‌صورت پشت-کارت،
 * و نشان «حاکم» اگه صندلی حاکم باشه. حلقه‌ی نور وقتی نوبتشه دور آواتار روشن می‌شه.
 */
@Composable
fun OpponentPod(
    seatLabel: String,
    username: String?,
    cardCount: Int,
    isHakem: Boolean,
    isTurn: Boolean,
    modifier: Modifier = Modifier,
    horizontal: Boolean = false,
    isBot: Boolean = false,
) {
    // آواتار بازیکنی که نوبتشه، کمی بالا و بزرگ‌تر میاد - قبلاً فقط سایه/حاشیه‌ش عوض می‌شد
    // و خودِ آواتار کاملاً بی‌حرکت می‌موند.
    val turnLift by animateFloatAsState(
        targetValue = if (isTurn) -6f else 0f,
        animationSpec = tween(300),
        label = "avatarTurnLift",
    )
    val turnScale by animateFloatAsState(
        targetValue = if (isTurn) 1.12f else 1f,
        animationSpec = tween(300),
        label = "avatarTurnScale",
    )

    val content: @Composable () -> Unit = {
        Box(contentAlignment = Alignment.Center) {
            TurnGlow(active = isTurn)
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .graphicsLayer {
                        translationY = turnLift.dp.toPx()
                        scaleX = turnScale
                        scaleY = turnScale
                    }
                    .shadow(if (isTurn) 10.dp else 3.dp, CircleShape)
                    .clip(CircleShape)
                    .background(
                        Brush.linearGradient(
                            listOf(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.surface),
                        )
                    )
                    .border(
                        width = if (isTurn) 2.dp else 1.dp,
                        color = if (isTurn) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.outline,
                        shape = CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = seatLabel, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            }
        }
    }

    if (horizontal) {
        Row(
            modifier = modifier,
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            content()
            NameAndMeta(username, isHakem, cardCount, isBot)
        }
    } else {
        Column(
            modifier = modifier,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            content()
            Spacer(modifier = Modifier.height(4.dp))
            NameAndMeta(username, isHakem, cardCount, isBot)
        }
    }
}

@Composable
private fun NameAndMeta(username: String?, isHakem: Boolean, cardCount: Int, isBot: Boolean = false) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isBot) {
                Text(
                    text = "🤖",
                    fontSize = 10.sp,
                )
            }
            Text(
                text = username ?: "در انتظار...",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                textAlign = TextAlign.Center,
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isHakem) {
                Text(
                    text = "حاکم",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.secondary,
                    fontWeight = FontWeight.Bold,
                )
            }
            if (cardCount > 0) {
                Text(
                    text = "🂠×$cardCount",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.sp,
                )
            }
        }
    }
}

/**
 * نماد کوچک خال حکم، برای نوار بالای صفحه. با یه چرخش-ورود کوچیک (از چرخیده و کوچیک به
 * حالت عادی) ظاهر می‌شه - قبلاً بدون هیچ انیمیشنی یهو کامل رندر می‌شد.
 */
@Composable
fun HokmBadge(suit: Suit?, modifier: Modifier = Modifier) {
    if (suit == null) return
    val color = when (suit) {
        Suit.HEARTS, Suit.DIAMONDS -> Color(0xFFDC2626)
        Suit.SPADES, Suit.CLUBS -> Color(0xFF0F172A)
    }

    // این remember(suit) عمداً به suit وابسته‌ست: هر بار خال حکم عوض می‌شه (دور جدید با
    // حکم متفاوت)، انیمیشن ورود از اول اجرا بشه، نه فقط یک‌بار برای کل عمر composable.
    var entered by remember(suit) { mutableStateOf(false) }
    LaunchedEffect(suit) { entered = true }
    val entryProgress by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(320, easing = androidx.compose.animation.core.EaseOutBack),
        label = "hokmBadgeEntry",
    )

    Row(
        modifier = modifier
            .graphicsLayer {
                rotationZ = (1f - entryProgress) * -35f
                val entryScale = 0.5f + 0.5f * entryProgress
                scaleX = entryScale
                scaleY = entryScale
                alpha = entryProgress
            }
            .clip(RoundedCornerShape(20.dp))
            .background(Color.White)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(text = suit.symbol, color = color, fontWeight = FontWeight.Bold, fontSize = 16.sp)
        Text(text = "حکم: ${suit.faLabel}", color = Color(0xFF111827), fontSize = 12.sp, fontWeight = FontWeight.Medium)
    }
}