package com.hokm.platform.ui.shop

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Diamond
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.Palette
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.InventoryItem
import com.hokm.platform.domain.ShopItem
import com.hokm.platform.domain.ShopItemCategory
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green400
import com.hokm.platform.ui.theme.Yellow400

@Composable
fun ShopScreen(
    onBack: () -> Unit,
    onNavigateToWallet: () -> Unit,
    onNavigateToGemStore: () -> Unit,
    viewModel: ShopViewModel = viewModel(),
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
            ShopScreenHeader(onBack = onBack, wallet = viewModel.wallet, onWalletClick = onNavigateToWallet)

            ShopTabRow(selectedTab = viewModel.selectedTab, onSelect = viewModel::selectTab)

            when (viewModel.selectedTab) {
                ShopTab.STORE -> StoreTabContent(viewModel)
                ShopTab.INVENTORY -> InventoryTabContent(viewModel)
            }
        }

        viewModel.insufficientFundsFor?.let { item ->
            InsufficientFundsDialog(
                item = item,
                onDismiss = viewModel::dismissInsufficientFunds,
                onBuyGems = {
                    viewModel.dismissInsufficientFunds()
                    onNavigateToGemStore()
                },
            )
        }
    }
}

@Composable
private fun ShopScreenHeader(
    onBack: () -> Unit,
    wallet: com.hokm.platform.domain.WalletSummary?,
    onWalletClick: () -> Unit,
) {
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
        Text(
            text = "شاپ",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.weight(1f))
        if (wallet != null) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.White.copy(alpha = 0.06f))
                    .clickable(onClick = onWalletClick)
                    .padding(vertical = 8.dp, horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(imageVector = Icons.Filled.MonetizationOn, contentDescription = null, tint = Yellow400, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text(text = "${wallet.coinBalance}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onBackground)
                Spacer(modifier = Modifier.width(10.dp))
                Icon(imageVector = Icons.Filled.Diamond, contentDescription = null, tint = Blue500, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text(text = "${wallet.gemBalance}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onBackground)
            }
            Spacer(modifier = Modifier.width(8.dp))
        }
    }
}

@Composable
private fun ShopTabRow(selectedTab: ShopTab, onSelect: (ShopTab) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .padding(4.dp),
    ) {
        TabChip(label = "فروشگاه", selected = selectedTab == ShopTab.STORE, onClick = { onSelect(ShopTab.STORE) }, modifier = Modifier.weight(1f))
        TabChip(label = "اقلام من", selected = selectedTab == ShopTab.INVENTORY, onClick = { onSelect(ShopTab.INVENTORY) }, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun TabChip(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) Blue500 else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            color = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun StoreTabContent(viewModel: ShopViewModel) {
    Column(modifier = Modifier.fillMaxSize()) {
        CategoryFilterRow(selected = viewModel.selectedCategory, onSelect = viewModel::selectCategory)

        if (viewModel.isLoadingItems && viewModel.items.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Blue500)
            }
            return
        }

        if (viewModel.items.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(
                    text = "آیتمی در این دسته موجود نیست",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            return
        }

        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            contentPadding = PaddingValues(20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            items(viewModel.items, key = { it.id }) { item ->
                ShopItemCard(
                    item = item,
                    isPending = viewModel.pendingItemId == item.id,
                    onPurchase = { viewModel.purchaseItem(item) },
                )
            }
        }

        viewModel.errorMessage?.let { message ->
            ErrorBanner(message = message, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
        }
    }
}

@Composable
private fun CategoryFilterRow(selected: ShopItemCategory?, onSelect: (ShopItemCategory?) -> Unit) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            CategoryChip(label = "همه", selected = selected == null, onClick = { onSelect(null) })
        }
        items(ShopItemCategory.entries.toList()) { category ->
            CategoryChip(label = category.displayName, selected = selected == category, onClick = { onSelect(category) })
        }
    }
}

@Composable
private fun CategoryChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(20.dp))
            .background(if (selected) Blue500 else Color.White.copy(alpha = 0.06f))
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp, horizontal = 16.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ShopItemCard(item: ShopItem, isPending: Boolean, onPurchase: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .padding(14.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1.3f)
                .clip(RoundedCornerShape(12.dp))
                .background(
                    Brush.linearGradient(colors = listOf(item.category.previewColor.copy(alpha = 0.35f), item.category.previewColor.copy(alpha = 0.12f))),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Filled.Palette,
                contentDescription = null,
                tint = item.category.previewColor,
                modifier = Modifier.size(36.dp),
            )
            if (item.owned) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(6.dp)
                        .clip(CircleShape)
                        .background(Green400),
                ) {
                    Icon(
                        imageVector = Icons.Filled.CheckCircle,
                        contentDescription = "خریداری‌شده",
                        tint = Color.White,
                        modifier = Modifier.size(18.dp).padding(2.dp),
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        Text(
            text = item.name,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.SemiBold,
        )
        Text(
            text = item.category.displayName,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(modifier = Modifier.height(10.dp))

        if (item.owned) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color.White.copy(alpha = 0.05f))
                    .padding(vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = "خریداری‌شده", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else if (isPending) {
            Box(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Blue500, modifier = Modifier.size(18.dp))
            }
        } else {
            Button(
                onClick = onPurchase,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (item.priceCoin != null) Yellow400.copy(alpha = 0.18f) else Blue500.copy(alpha = 0.18f),
                ),
                contentPadding = PaddingValues(vertical = 8.dp),
            ) {
                Icon(
                    imageVector = if (item.priceCoin != null) Icons.Filled.MonetizationOn else Icons.Filled.Diamond,
                    contentDescription = null,
                    tint = if (item.priceCoin != null) Yellow400 else Blue500,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "${item.priceCoin ?: item.priceGem ?: 0}",
                    color = if (item.priceCoin != null) Yellow400 else Blue500,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun InventoryTabContent(viewModel: ShopViewModel) {
    if (viewModel.isLoadingInventory && viewModel.inventory.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = Blue500)
        }
        return
    }

    if (viewModel.inventory.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(
                text = "هنوز هیچ آیتمی نخریدی",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        contentPadding = PaddingValues(20.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        items(viewModel.inventory, key = { it.inventoryId }) { entry ->
            InventoryItemCard(
                entry = entry,
                isPending = viewModel.pendingItemId == entry.shopItemId,
                onActivate = { viewModel.activateItem(entry) },
            )
        }
    }
}

@Composable
private fun InventoryItemCard(entry: InventoryItem, isPending: Boolean, onActivate: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(if (entry.isActive) Green400.copy(alpha = 0.08f) else Color.White.copy(alpha = 0.04f))
            .padding(14.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1.3f)
                .clip(RoundedCornerShape(12.dp))
                .background(
                    Brush.linearGradient(colors = listOf(entry.category.previewColor.copy(alpha = 0.35f), entry.category.previewColor.copy(alpha = 0.12f))),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = Icons.Filled.Palette, contentDescription = null, tint = entry.category.previewColor, modifier = Modifier.size(36.dp))
        }

        Spacer(modifier = Modifier.height(10.dp))

        Text(text = entry.name, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.SemiBold)
        Text(text = entry.category.displayName, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

        Spacer(modifier = Modifier.height(10.dp))

        when {
            entry.isActive -> {
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Green400.copy(alpha = 0.16f)).padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(imageVector = Icons.Filled.CheckCircle, contentDescription = null, tint = Green400, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(text = "فعال", style = MaterialTheme.typography.bodySmall, color = Green400, fontWeight = FontWeight.SemiBold)
                }
            }
            !entry.category.isActivatable -> {
                Box(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                    Text(text = "غیرقابل‌فعال‌سازی", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            isPending -> {
                Box(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = Blue500, modifier = Modifier.size(18.dp))
                }
            }
            else -> {
                Button(
                    onClick = onActivate,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Blue500),
                    contentPadding = PaddingValues(vertical = 8.dp),
                ) {
                    Text(text = "فعال‌سازی")
                }
            }
        }
    }
}

@Composable
private fun InsufficientFundsDialog(item: ShopItem, onDismiss: () -> Unit, onBuyGems: () -> Unit) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .clip(RoundedCornerShape(20.dp))
                .background(Dark800)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(imageVector = Icons.Filled.Diamond, contentDescription = null, tint = Blue500, modifier = Modifier.size(40.dp))
            Spacer(modifier = Modifier.height(12.dp))
            Text(
                text = "موجودی کافی نیست",
                style = MaterialTheme.typography.titleLarge,
                color = Color.White,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "برای خرید «${item.name}» باید کیف‌پولت رو شارژ کنی",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(20.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = onDismiss, colors = ButtonDefaults.buttonColors(containerColor = Color.White.copy(alpha = 0.08f))) {
                    Text(text = "بی‌خیال")
                }
                Button(onClick = onBuyGems, colors = ButtonDefaults.buttonColors(containerColor = Blue500)) {
                    Text(text = "خرید الماس")
                }
            }
        }
    }
}

@Composable
private fun ErrorBanner(message: String, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.error.copy(alpha = 0.16f))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(imageVector = Icons.Filled.ErrorOutline, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(18.dp))
        Spacer(modifier = Modifier.width(8.dp))
        Text(text = message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    }
}

/** رنگ پیش‌نمایش هر دسته - چون فعلاً imageUrl واقعی نداریم، این رنگ‌ها جای placeholder بصری رو پر می‌کنن. */
private val ShopItemCategory.previewColor: Color
    get() = when (this) {
        ShopItemCategory.CARD_BACK -> Color(0xFF3B82F6)
        ShopItemCategory.TABLE_THEME -> Color(0xFF22C55E)
        ShopItemCategory.BACKGROUND -> Color(0xFF8B5CF6)
        ShopItemCategory.AVATAR_FRAME -> Color(0xFFF59E0B)
        ShopItemCategory.AVATAR -> Color(0xFFEC4899)
        ShopItemCategory.USERNAME_COLOR -> Color(0xFFEF4444)
        ShopItemCategory.EMOTE -> Color(0xFF14B8A6)
        ShopItemCategory.SOUND_EFFECT -> Color(0xFF6366F1)
        ShopItemCategory.WIN_ANIMATION -> Color(0xFFFACC15)
    }