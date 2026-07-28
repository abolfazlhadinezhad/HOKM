package com.hokm.platform.ui.game

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hokm.platform.domain.Card
import com.hokm.platform.domain.Suit
import com.hokm.platform.ui.theme.SuitBlack
import com.hokm.platform.ui.theme.SuitRed

// این دو gradient برای همه‌ی کارت‌ها مشترک و ثابتن (به هیچ پارامتری وابسته نیستن)، پس
// به‌جای ساختن یک Brush.linearGradient تازه در هر recomposition (که با انیمیشن‌های
// graphicsLayer/animateFloatAsState روی TrickArea و PlayerHandArc خیلی زیاد اتفاق می‌افته -
// هر کارت دست/میز هر فریم)، فقط یک‌بار در سطح فایل ساخته می‌شن.
private val FACE_DOWN_GRADIENT = Brush.linearGradient(
    colors = listOf(Color(0xFF1D4ED8), Color(0xFF1E3A8A)),
    start = Offset(0f, 0f),
    end = Offset(200f, 200f),
)
private val FACE_UP_GRADIENT = Brush.linearGradient(
    colors = listOf(Color(0xFFFFFFFF), Color(0xFFF1F1F4)),
    start = Offset(0f, 0f),
    end = Offset(160f, 220f),
)

/**
 * یک کارت بازی با جلوه‌ی شبه‌سه‌بعدی: سایه‌ی نرم زیرش، gradient نوری از بالا-چپ
 * (انگار نور از بالای میز می‌تابه)، و یک لبه‌ی ظریف که حس ضخامت فیزیکی کارت رو می‌ده.
 *
 * @param rotationDeg چرخش جزئی برای چیدمان فن‌مانند دست بازیکن یا کارت‌های روی میز
 * @param translateYForArc جابه‌جایی عمودی برای شکل قوسی دست (کارت‌های کناری کمی بالاترن)
 * @param elevated وقتی true، سایه و بلندی بیشتری داره (کارت‌های قابل‌بازی/هایلایت)
 */
@Composable
fun PlayingCardView(
    card: Card,
    modifier: Modifier = Modifier,
    width: Dp = 56.dp,
    height: Dp = 80.dp,
    faceDown: Boolean = false,
    enabled: Boolean = true,
    dimmed: Boolean = false,
    elevated: Boolean = false,
    rotationDeg: Float = 0f,
    translateYForArc: Dp = 0.dp,
    onClick: (() -> Unit)? = null,
) {
    val suitColor = when (card.suit) {
        Suit.HEARTS, Suit.DIAMONDS -> SuitRed
        Suit.SPADES, Suit.CLUBS -> SuitBlack
    }

    val shadowElevation = if (elevated) 14.dp else 5.dp

    Box(
        modifier = modifier
            .graphicsLayer {
                rotationZ = rotationDeg
                translationY = translateYForArc.toPx()
            }
            .size(width, height)
            .shadow(
                elevation = shadowElevation,
                shape = RoundedCornerShape(8.dp),
                clip = false,
                ambientColor = Color.Black.copy(alpha = 0.5f),
                spotColor = Color.Black.copy(alpha = 0.6f),
            )
            .clip(RoundedCornerShape(8.dp))
            .background(if (faceDown) FACE_DOWN_GRADIENT else FACE_UP_GRADIENT)
            .border(
                width = if (enabled && !faceDown) 1.5.dp else 1.dp,
                color = when {
                    faceDown -> Color(0xFF3B5BDB)
                    enabled -> Color(0xFFD1D5DB)
                    else -> Color(0xFFE5E7EB)
                },
                shape = RoundedCornerShape(8.dp),
            )
            .then(
                if (onClick != null && enabled) Modifier.clickable(onClick = onClick) else Modifier
            )
            .graphicsLayer {
                alpha = if (dimmed) 0.45f else 1f
            },
        contentAlignment = Alignment.Center,
    ) {
        if (faceDown) {
            // پشت کارت: الگوی ساده‌ی خطوط برای حس بافت پارچه‌ای
            Box(
                modifier = Modifier
                    .size(width - 10.dp, height - 10.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .border(1.dp, Color(0xFF60A5FA).copy(alpha = 0.6f), RoundedCornerShape(5.dp)),
            )
        } else {
            // عدد/خال گوشه‌ی بالا-چپ - مثل کارت‌های واقعی. این عمداً *گوشه‌ست* نه مرکز:
            // وقتی کارت‌ها تو دست یا وسط میز روی هم overlap می‌کنن، همیشه یک نوار عمودی از
            // سمت چپ هر کارت بیرون از کارتِ بعدی (که رویش می‌شینه) دیده می‌مونه، و چون
            // مارکر همون‌جاست، شماره/خال کارت حتی زیر overlap هم همیشه خونا می‌مونه -
            // بر خلاف حالت قبلی که عدد وسط کارت بود و زیر کارت بعدی کامل گم می‌شد.
            Column(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(start = 3.dp, top = 2.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = card.displayRank,
                    fontSize = (width.value * 0.24f).sp,
                    fontWeight = FontWeight.Bold,
                    color = suitColor,
                    lineHeight = (width.value * 0.24f).sp,
                )
                Text(
                    text = card.displaySuit,
                    fontSize = (width.value * 0.24f).sp,
                    color = suitColor,
                    lineHeight = (width.value * 0.24f).sp,
                )
            }

            // همون مارکر تکرار می‌شه پایین-راست (وارونه)، دقیقاً مثل کارت‌های واقعی - برای
            // وقتی کارت‌های دیگه از سمت راست/پایین روی این کارت overlap می‌کنن.
            Column(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 3.dp, bottom = 2.dp)
                    .graphicsLayer { rotationZ = 180f },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = card.displayRank,
                    fontSize = (width.value * 0.24f).sp,
                    fontWeight = FontWeight.Bold,
                    color = suitColor,
                    lineHeight = (width.value * 0.24f).sp,
                )
                Text(
                    text = card.displaySuit,
                    fontSize = (width.value * 0.24f).sp,
                    color = suitColor,
                    lineHeight = (width.value * 0.24f).sp,
                )
            }

            // نماد بزرگ خال در مرکز کارت (تزئینی، مثل کارت‌های واقعی) - وقتی کارت overlap
            // نداره (مثلاً کارت‌های وسط میز) کارت رو کامل و خوانا نشون می‌ده.
            Text(
                text = card.displaySuit,
                fontSize = (width.value * 0.4f).sp,
                color = suitColor.copy(alpha = 0.55f),
                modifier = Modifier.align(Alignment.Center),
            )
        }
    }
}

/** نسخه‌ی کوچک/فشرده برای نمایش تعداد کارت باقی‌مانده‌ی حریف‌ها (فقط پشت کارت). */
@Composable
fun FaceDownStack(count: Int, modifier: Modifier = Modifier, cardWidth: Dp = 30.dp, cardHeight: Dp = 42.dp) {
    Box(modifier = modifier.size(cardWidth + (minOf(count, 5) * 6).dp, cardHeight)) {
        val shown = minOf(count, 5)
        for (i in 0 until shown) {
            PlayingCardView(
                card = Card(id = "back$i", suit = Suit.SPADES, rank = "?"),
                faceDown = true,
                width = cardWidth,
                height = cardHeight,
                modifier = Modifier
                    .graphicsLayer { translationX = (i * 6).dp.toPx() },
            )
        }
    }
}
