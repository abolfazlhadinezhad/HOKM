package com.hokm.platform.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val DarkColorScheme = darkColorScheme(
    primary = Blue500,
    onPrimary = Light100,
    primaryContainer = Blue700,
    secondary = Green500,
    onSecondary = Light100,
    background = Dark900,
    onBackground = Light200,
    surface = Dark800,
    onSurface = Light200,
    surfaceVariant = Dark700,
    onSurfaceVariant = Light300,
    error = Red500,
    onError = Light100,
)

@Composable
fun HokmTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = DarkColorScheme,
        typography = Typography,
        content = content,
    )
}
