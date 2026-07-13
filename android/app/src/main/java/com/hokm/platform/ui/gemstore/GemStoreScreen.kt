package com.hokm.platform.ui.wallet

import android.annotation.SuppressLint
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Diamond
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.domain.GemPackage
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import kotlinx.coroutines.delay

/**
 * صفحه‌ی خرید الماس با پول واقعی (فاز ۱۰). لیست بسته‌ها رو نشون می‌ده؛ با انتخاب
 * یک بسته، `POST /api/payment/request` صدا زده می‌شه و `paymentUrl` برگشتی تو یک
 * WebView تمام‌صفحه باز می‌شه. وقتی WebView به مسیر `/api/payment/callback` برسه
 * (یعنی زرین‌پال کاربر رو برگردونده و بک‌اند verify رو انجام داده)، WebView بسته
 * می‌شه و موجودی کیف‌پول دوباره از سرور خونده می‌شه.
 */
@Composable
fun GemStoreScreen(
    onBack: () -> Unit,
    viewModel: GemStoreViewModel = viewModel(),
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
            GemStoreHeader(onBack = onBack, wallet = viewModel.wallet)

            if (viewModel.isLoading && viewModel.packages.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = Blue500)
                }
            } else if (viewModel.packages.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        text = "در حال حاضر بسته‌ی الماسی موجود نیست",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    items(viewModel.packages, key = { it.id }) { pkg ->
                        GemPackageCard(
                            pkg = pkg,
                            isPending = viewModel.isCreatingPayment,
                            onClick = { viewModel.startPurchase(pkg) },
                        )
                    }

                    viewModel.errorMessage?.let { message ->
                        item { ErrorBanner(message = message) }
                    }
                }
            }
        }

        // WebView تمام‌صفحه برای درگاه زرین‌پال - فقط وقتی activePaymentUrl مقدار داره نشون داده می‌شه.
        viewModel.activePaymentUrl?.let { url ->
            PaymentWebViewOverlay(
                url = url,
                onFinished = viewModel::onPaymentFlowFinished,
                onDismiss = viewModel::dismissWebView,
            )
        }
    }
}

@Composable
private fun GemStoreHeader(onBack: () -> Unit, wallet: com.hokm.platform.domain.WalletSummary?) {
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
            text = "خرید الماس",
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
                    .padding(vertical = 8.dp, horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(imageVector = Icons.Filled.Diamond, contentDescription = null, tint = Blue500, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text(text = "${wallet.gemBalance}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onBackground)
            }
            Spacer(modifier = Modifier.width(8.dp))
        }
    }
}

@Composable
private fun GemPackageCard(pkg: GemPackage, isPending: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .clickable(enabled = !isPending, onClick = onClick)
            .padding(vertical = 16.dp, horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(Blue500.copy(alpha = 0.16f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = Icons.Filled.Diamond, contentDescription = null, tint = Blue500, modifier = Modifier.size(24.dp))
        }
        Spacer(modifier = Modifier.width(14.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = pkg.name,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "${pkg.gemAmount} الماس",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (isPending) {
            CircularProgressIndicator(color = Blue500, modifier = Modifier.size(22.dp))
        } else {
            Button(
                onClick = onClick,
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Blue500),
            ) {
                Text(text = "${"%,d".format(pkg.priceToman)} تومان")
            }
        }
    }
}

/**
 * WebView تمام‌صفحه‌ی درگاه پرداخت. طبق مستندات فاز ۱۰، بک‌اند خودش callback
 * زرین‌پال رو می‌گیره، verify می‌کنه و یک صفحه‌ی HTML نتیجه نشون می‌ده - این
 * Composable با چک کردن مسیر URL (شامل بودن "/payment/callback") تشخیص می‌ده
 * که کاربر به صفحه‌ی نتیجه رسیده و بعد از یک تاخیر کوتاه (تا کاربر پیام نتیجه
 * رو ببینه) خودکار بسته می‌شه و onFinished رو صدا می‌زنه.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun PaymentWebViewOverlay(
    url: String,
    onFinished: () -> Unit,
    onDismiss: () -> Unit,
) {
    var isLoading by remember { mutableStateOf(true) }
    var reachedCallback by remember { mutableStateOf(false) }

    // دامنه‌ی سرور رو عمداً چک نمی‌کنیم (ممکنه ری‌دایرکت میانی زرین‌پال دامنه‌ی
    // متفاوتی داشته باشه)، فقط مسیر callback رو تشخیص می‌دیم.
    fun isCallbackUrl(loadedUrl: String): Boolean =
        loadedUrl.contains("/api/payment/callback") || loadedUrl.contains("/payment/callback")

    LaunchedEffect(reachedCallback) {
        if (reachedCallback) {
            // به کاربر یه لحظه فرصت بده صفحه‌ی نتیجه (موفق/ناموفق) رو ببینه، بعد خودکار برگرد.
            delay(1500)
            onFinished()
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(Dark900)) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { context ->
                WebView(context).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView?, loadedUrl: String?) {
                            super.onPageFinished(view, loadedUrl)
                            isLoading = false
                            if (loadedUrl != null && isCallbackUrl(loadedUrl)) {
                                reachedCallback = true
                            }
                        }

                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: WebResourceRequest?,
                        ): Boolean {
                            val requestUrl = request?.url?.toString()
                            if (requestUrl != null && isCallbackUrl(requestUrl)) {
                                reachedCallback = true
                            }
                            return false
                        }
                    }
                    loadUrl(url)
                }
            },
            update = { /* URL فقط یک‌بار موقع ساخت لود می‌شه */ },
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Dark900.copy(alpha = 0.92f))
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onDismiss) {
                Icon(imageVector = Icons.Filled.Close, contentDescription = "بستن", tint = Color.White)
            }
            Spacer(modifier = Modifier.weight(1f))
            Text(
                text = "درگاه پرداخت زرین‌پال",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White.copy(alpha = 0.85f),
            )
            Spacer(modifier = Modifier.weight(1f))
            Spacer(modifier = Modifier.size(48.dp))
        }

        if (isLoading) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Blue500)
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
