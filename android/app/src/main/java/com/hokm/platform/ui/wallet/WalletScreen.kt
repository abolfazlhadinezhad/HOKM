package com.hokm.platform.ui.wallet

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Diamond
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.CurrencyType
import com.hokm.platform.domain.DailyRewardClaim
import com.hokm.platform.domain.DailyRewardStatus
import com.hokm.platform.domain.WalletSummary
import com.hokm.platform.domain.WalletTransaction
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green400
import com.hokm.platform.ui.theme.Red400
import com.hokm.platform.ui.theme.Yellow400

@Composable
fun WalletScreen(
    onBack: () -> Unit,
    onNavigateToShop: () -> Unit,
    onNavigateToGemStore: () -> Unit,
    viewModel: WalletViewModel = viewModel(),
) {
    LaunchedEffect(Unit) {
        viewModel.loadInitial()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            WalletScreenHeader(onBack = onBack)

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                item {
                    BalanceCard(
                        wallet = viewModel.wallet,
                        isLoading = viewModel.isLoadingWallet && viewModel.wallet == null,
                        onBuyGems = onNavigateToGemStore,
                    )
                }

                item {
                    DailyRewardCard(
                        status = viewModel.dailyRewardStatus,
                        isClaiming = viewModel.isClaimingDailyReward,
                        onClaim = viewModel::claimDailyReward,
                    )
                }

                item {
                    ShopEntryCard(onClick = onNavigateToShop)
                }

                item {
                    Text(
                        text = "تاریخچه‌ی تراکنش‌ها",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.SemiBold,
                    )
                }

                if (viewModel.isLoadingTransactions && viewModel.transactions.isEmpty()) {
                    item {
                        Box(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = Blue500)
                        }
                    }
                } else if (viewModel.transactions.isEmpty()) {
                    item {
                        Text(
                            text = "هنوز هیچ تراکنشی ثبت نشده",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                        )
                    }
                } else {
                    items(viewModel.transactions, key = { it.id }) { tx ->
                        TransactionRow(tx)
                    }

                    item {
                        if (viewModel.isLoadingTransactions) {
                            Box(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator(color = Blue500, modifier = Modifier.size(20.dp))
                            }
                        } else {
                            LoadMoreButton(onClick = { viewModel.loadMoreTransactions() })
                        }
                    }
                }

                viewModel.errorMessage?.let { message ->
                    item { ErrorBanner(message = message) }
                }

                item { Spacer(modifier = Modifier.height(8.dp)) }
            }
        }

        viewModel.lastClaimResult?.let { result ->
            DailyRewardClaimedDialog(result = result, onDismiss = viewModel::dismissClaimResult)
        }
    }
}

@Composable
private fun WalletScreenHeader(onBack: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onBack) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = "بازگشت",
                tint = MaterialTheme.colorScheme.onBackground,
            )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
            text = "کیف‌پول",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun BalanceCard(wallet: WalletSummary?, isLoading: Boolean, onBuyGems: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .padding(20.dp),
    ) {
        if (isLoading || wallet == null) {
            Box(modifier = Modifier.fillMaxWidth().height(80.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Blue500)
            }
            return@Column
        }

        Row(modifier = Modifier.fillMaxWidth()) {
            CurrencyPill(
                icon = Icons.Filled.MonetizationOn,
                color = Yellow400,
                amount = wallet.coinBalance,
                label = "سکه",
                modifier = Modifier.weight(1f),
            )
            Spacer(modifier = Modifier.width(12.dp))
            CurrencyPill(
                icon = Icons.Filled.Diamond,
                color = Blue500,
                amount = wallet.gemBalance,
                label = "الماس",
                modifier = Modifier.weight(1f),
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        Button(
            onClick = onBuyGems,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Blue500),
            shape = RoundedCornerShape(12.dp),
        ) {
            Icon(imageVector = Icons.Filled.Diamond, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "خرید الماس")
        }
    }
}

@Composable
private fun CurrencyPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: Color,
    amount: Int,
    label: String,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(color.copy(alpha = 0.12f))
            .padding(vertical = 14.dp, horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(imageVector = icon, contentDescription = label, tint = color, modifier = Modifier.size(24.dp))
        Spacer(modifier = Modifier.width(10.dp))
        Column {
            Text(
                text = "$amount",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            Text(text = label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun DailyRewardCard(status: DailyRewardStatus?, isClaiming: Boolean, onClaim: () -> Unit) {
    val claimed = status?.claimedToday == true

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(
                if (claimed) SolidColor(Color.White.copy(alpha = 0.04f))
                else Brush.linearGradient(colors = listOf(Color(0xFFF59E0B), Color(0xFFD97706))),
            )
            .padding(vertical = 16.dp, horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(Color.White.copy(alpha = if (claimed) 0.06f else 0.2f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = if (claimed) Icons.Filled.CheckCircle else Icons.Filled.CardGiftcard,
                contentDescription = null,
                tint = if (claimed) Green400 else Color.White,
            )
        }
        Spacer(modifier = Modifier.width(14.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = if (claimed) "جایزه‌ی امروز رو گرفتی" else "جایزه‌ی روزانه‌ات رو بگیر",
                style = MaterialTheme.typography.titleMedium,
                color = if (claimed) MaterialTheme.colorScheme.onBackground else Color.White,
                fontWeight = FontWeight.Bold,
            )
            val streakText = when {
                status == null -> "در حال بارگذاری..."
                claimed -> "روز ${status.currentStreak} استریک - فردا برگرد"
                else -> "روز ${status.nextStreakDay} · ${status.nextRewardCoin} سکه"
            }
            Text(
                text = streakText,
                style = MaterialTheme.typography.bodySmall,
                color = if (claimed) MaterialTheme.colorScheme.onSurfaceVariant else Color.White.copy(alpha = 0.85f),
            )
        }
        if (!claimed) {
            if (isClaiming) {
                CircularProgressIndicator(color = Color.White, modifier = Modifier.size(24.dp))
            } else {
                Button(
                    onClick = onClaim,
                    enabled = status != null,
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text(text = "دریافت", color = Color(0xFFD97706), fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun ShopEntryCard(onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .clickable(onClick = onClick)
            .padding(vertical = 14.dp, horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(Blue500.copy(alpha = 0.18f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = Icons.Filled.ShoppingBag, contentDescription = null, tint = Blue500, modifier = Modifier.size(20.dp))
        }
        Spacer(modifier = Modifier.width(14.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "شاپ",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "طرح کارت، تم میز و بیشتر",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun TransactionRow(tx: WalletTransaction) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.03f))
            .padding(vertical = 12.dp, horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = if (tx.currencyType == CurrencyType.GEM) Icons.Filled.Diamond else Icons.Filled.MonetizationOn,
            contentDescription = null,
            tint = if (tx.isCredit) Green400 else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(20.dp),
        )
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = tx.displayLabel,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                text = tx.createdAt,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(
            text = if (tx.isCredit) "+${tx.amount}" else "${tx.amount}",
            style = MaterialTheme.typography.titleMedium,
            color = if (tx.isCredit) Green400 else Red400,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun LoadMoreButton(onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.Center,
    ) {
        Text(text = "نمایش بیشتر", color = Blue500, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun DailyRewardClaimedDialog(result: DailyRewardClaim, onDismiss: () -> Unit) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .clip(RoundedCornerShape(20.dp))
                .background(Dark800)
                .padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                imageVector = Icons.Filled.CardGiftcard,
                contentDescription = null,
                tint = Yellow400,
                modifier = Modifier.size(48.dp),
            )
            Spacer(modifier = Modifier.height(12.dp))
            Text(
                text = "+${result.rewardCoin} سکه گرفتی!",
                style = MaterialTheme.typography.headlineSmall,
                color = Color.White,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "روز ${result.streakDay} استریک",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.height(20.dp))
            Button(onClick = onDismiss, colors = ButtonDefaults.buttonColors(containerColor = Blue500)) {
                Text(text = "باشه")
            }
        }
    }
}

@Composable
private fun ErrorBanner(message: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.error.copy(alpha = 0.16f))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = Icons.Filled.ErrorOutline,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(18.dp),
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(text = message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    }
}