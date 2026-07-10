package com.hokm.platform.ui.login

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.hokm.platform.ui.theme.Blue500
import com.hokm.platform.ui.theme.Dark800
import com.hokm.platform.ui.theme.Dark900
import com.hokm.platform.ui.theme.Green500
import kotlinx.coroutines.delay

private const val OTP_LENGTH = 5
private const val RESEND_COOLDOWN_SECONDS = 60

@Composable
fun OtpScreen(
    phoneNumber: String,
    onLoginSuccess: () -> Unit,
    viewModel: LoginViewModel = viewModel(),
) {
    var code by remember { mutableStateOf("") }
    var secondsLeft by remember { mutableIntStateOf(RESEND_COOLDOWN_SECONDS) }

    LaunchedEffect(Unit) {
        while (secondsLeft > 0) {
            delay(1000)
            secondsLeft--
        }
    }

    // ورود خودکار وقتی ۵ رقم کامل شد - بدون نیاز به لمس دکمه‌ی تایید
    LaunchedEffect(code) {
        if (code.length == OTP_LENGTH && !viewModel.isLoading) {
            viewModel.verifyOtp(phoneNumber, code, onLoginSuccess)
        }
    }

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

                OtpDigitsInput(
                    code = code,
                    onCodeChange = { code = it },
                    length = OTP_LENGTH,
                )

                Spacer(modifier = Modifier.height(20.dp))

                if (viewModel.isLoading) {
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                } else {
                    PrimaryGradientButton(
                        text = "تایید",
                        enabled = code.length == OTP_LENGTH,
                        onClick = { viewModel.verifyOtp(phoneNumber, code, onLoginSuccess) },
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

/**
 * ورودی کد OTP به‌شکل چند خونه‌ی جدا: یک BasicTextField نامرئی کل تایپ رو می‌گیره
 * و یک ردیف باکس بالای آن فقط برای نمایش رقم‌هاست - تجربه‌ی رایج اپ‌های OTP.
 */
@Composable
private fun OtpDigitsInput(code: String, onCodeChange: (String) -> Unit, length: Int) {
    val focusRequester = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
    }

    Box(modifier = Modifier.fillMaxWidth().height(56.dp)) {
        BasicTextField(
            value = code,
            onValueChange = { input ->
                val digitsOnly = input.filter { it.isDigit() }
                if (digitsOnly.length <= length) onCodeChange(digitsOnly)
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            singleLine = true,
            cursorBrush = SolidColor(Color.Transparent),
            modifier = Modifier
                .fillMaxSize()
                .focusRequester(focusRequester)
                .alpha(0f),
        )

        Row(
            modifier = Modifier
                .fillMaxSize()
                .clickable { focusRequester.requestFocus() },
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            repeat(length) { index ->
                val digit = code.getOrNull(index)?.toString()
                val isCurrent = index == code.length
                OtpDigitBox(
                    digit = digit,
                    highlighted = isCurrent,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }
        }
    }
}

@Composable
private fun OtpDigitBox(digit: String?, highlighted: Boolean, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(if (digit != null) Color.White.copy(alpha = 0.09f) else Color.White.copy(alpha = 0.04f))
            .border(
                width = if (highlighted) 1.5.dp else 1.dp,
                color = if (highlighted) Green500 else Color.White.copy(alpha = 0.14f),
                shape = RoundedCornerShape(12.dp),
            ),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = digit ?: "",
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
        )
    }
}