package com.hokm.platform.ui.settings

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.ui.login.AuthBrandHeader
import com.hokm.platform.ui.login.AuthErrorBanner
import com.hokm.platform.ui.login.LoginViewModel
import com.hokm.platform.ui.login.PrimaryGradientButton
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green500
import kotlinx.coroutines.delay

private const val OTP_LENGTH = 5
private const val RESEND_COOLDOWN_SECONDS = 60

/**
 * ورود شماره از داخل تنظیمات - مخصوص ارتقای حساب مهمان به حساب کامل. این صفحه
 * برخلاف صفحه‌ی لاگین قدیمی (که حذف شد چون لاگین دیگه اجباریِ ابتدای اپ نیست)
 * دکمه‌ی برگشت داره، چون کاربر همین الان هم داخل بازیه.
 */
@Composable
fun LinkPhoneScreen(
    onBack: () -> Unit,
    onPhoneVerified: (phoneNumber: String) -> Unit,
    viewModel: LoginViewModel = viewModel(),
) {
    var phoneNumber by remember { mutableStateOf("") }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 60.dp)
                .size(280.dp)
                .background(
                    Brush.radialGradient(colors = listOf(Blue500.copy(alpha = 0.25f), Color.Transparent)),
                ),
        )

        IconButton(onClick = onBack, modifier = Modifier.padding(8.dp)) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = "برگشت",
                tint = MaterialTheme.colorScheme.onBackground,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            AuthBrandHeader(subtitle = "با شماره‌ات وارد شو تا پیشرفتت همیشه حفظ بمونه")

            Spacer(modifier = Modifier.height(48.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color.White.copy(alpha = 0.05f))
                    .padding(20.dp),
            ) {
                Text(
                    text = "شماره موبایل",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(16.dp))

                OutlinedTextField(
                    value = phoneNumber,
                    onValueChange = { input -> phoneNumber = input.filter { it.isDigit() || it == '+' } },
                    placeholder = { Text("09xxxxxxxxx") },
                    leadingIcon = { Icon(imageVector = Icons.Filled.Phone, contentDescription = null) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        unfocusedBorderColor = Color.White.copy(alpha = 0.18f),
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(modifier = Modifier.height(20.dp))

                if (viewModel.isLoading) {
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                } else {
                    PrimaryGradientButton(
                        text = "ارسال کد تایید",
                        enabled = phoneNumber.length >= 10,
                        onClick = { viewModel.requestOtp(phoneNumber) { onPhoneVerified(phoneNumber) } },
                    )
                }

                AnimatedVisibility(visible = viewModel.errorMessage != null) {
                    AuthErrorBanner(message = viewModel.errorMessage ?: "", modifier = Modifier.padding(top = 14.dp))
                }
            }
        }
    }
}

/** مرحله‌ی دوم لینک کردن شماره - وارد کردن کد OTP و تکمیل ارتقای حساب. */
@Composable
fun LinkPhoneOtpScreen(
    phoneNumber: String,
    onBack: () -> Unit,
    onLinked: () -> Unit,
    viewModel: LoginViewModel = viewModel(),
) {
    var code by remember { mutableStateOf("") }
    var secondsLeft by remember { mutableIntStateOf(RESEND_COOLDOWN_SECONDS) }

    LaunchedEffectCountdown(secondsLeft) { secondsLeft = it }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(colors = listOf(Dark900, Dark800))),
    ) {
        IconButton(onClick = onBack, modifier = Modifier.padding(8.dp)) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = "برگشت",
                tint = MaterialTheme.colorScheme.onBackground,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            AuthBrandHeader(subtitle = "کد ۵ رقمی به شماره‌ی $phoneNumber ارسال شد")

            Spacer(modifier = Modifier.height(48.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color.White.copy(alpha = 0.05f))
                    .padding(20.dp),
            ) {
                Text(
                    text = "کد تایید رو وارد کن",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )

                Spacer(modifier = Modifier.height(20.dp))

                OutlinedTextField(
                    value = code,
                    onValueChange = { input ->
                        val digitsOnly = input.filter { it.isDigit() }
                        if (digitsOnly.length <= OTP_LENGTH) code = digitsOnly
                    },
                    placeholder = { Text("• • • • •") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        unfocusedBorderColor = Color.White.copy(alpha = 0.18f),
                        focusedBorderColor = Green500,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(modifier = Modifier.height(20.dp))

                if (viewModel.isLoading) {
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                } else {
                    PrimaryGradientButton(
                        text = "تایید و ورود",
                        enabled = code.length == OTP_LENGTH,
                        onClick = { viewModel.linkPhone(phoneNumber, code, onLinked) },
                    )
                }

                AnimatedVisibility(visible = viewModel.errorMessage != null) {
                    AuthErrorBanner(message = viewModel.errorMessage ?: "", modifier = Modifier.padding(top = 14.dp))
                }

                Spacer(modifier = Modifier.height(16.dp))

                Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    if (secondsLeft > 0) {
                        Text(
                            text = "ارسال مجدد کد تا ${secondsLeft}s",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else {
                        TextButton(
                            onClick = {
                                viewModel.requestOtp(phoneNumber) {}
                                secondsLeft = RESEND_COOLDOWN_SECONDS
                                code = ""
                            },
                            enabled = !viewModel.isLoading,
                        ) {
                            Text("ارسال مجدد کد", color = MaterialTheme.colorScheme.secondary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LaunchedEffectCountdown(secondsLeft: Int, onTick: (Int) -> Unit) {
    androidx.compose.runtime.LaunchedEffect(Unit) {
        var remaining = secondsLeft
        while (remaining > 0) {
            delay(1000)
            remaining--
            onTick(remaining)
        }
    }
}
