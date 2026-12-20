package com.example.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.data.ReaderColorMode
import com.example.data.ReaderTheme

val InterFont = FontFamily(
    Font(R.font.inter, FontWeight.Normal),
    Font(R.font.inter, FontWeight.Medium),
    Font(R.font.inter, FontWeight.SemiBold),
    Font(R.font.inter, FontWeight.Bold)
)

val MerriweatherFont = FontFamily(
    Font(R.font.merriweather, FontWeight.Normal),
    Font(R.font.merriweather, FontWeight.Bold)
)

val JetBrainsMonoFont = FontFamily(
    Font(R.font.jetbrains_mono, FontWeight.Normal),
    Font(R.font.jetbrains_mono, FontWeight.Medium),
    Font(R.font.jetbrains_mono, FontWeight.Bold)
)

// Fire Counsel Ember Signature Tokens
val EmberPrimary = Color(0xFFFB5A17)
val EmberGlow = Color(0xFFFF9E2F)
val GoodGreen = Color(0xFF53D39B)
val BadRed = Color(0xFFFF6B6B)
val InfoBlue = Color(0xFF7AA7FF)
val WarnAmber = Color(0xFFFFD262)

// Dark (Signature)
private val DarkColorScheme = darkColorScheme(
    primary = EmberPrimary,
    onPrimary = Color(0xFF140B06),
    primaryContainer = Color(0xFF3A1D12),
    onPrimaryContainer = Color(0xFFFFD9C6),
    secondary = EmberGlow,
    onSecondary = Color(0xFF1A0F05),
    secondaryContainer = Color(0xFF2E1E14),
    onSecondaryContainer = Color(0xFFFFE4C4),
    tertiary = GoodGreen,
    background = Color(0xFF0B080A),
    onBackground = Color(0xFFF4EBE7),
    surface = Color(0xFF151014),
    onSurface = Color(0xFFF4EBE7),
    surfaceVariant = Color(0xFF211716),
    onSurfaceVariant = Color(0xFFA08B83),
    surfaceContainerLowest = Color(0xFF0B080A),
    surfaceContainerLow = Color(0xFF151014),
    surfaceContainer = Color(0xFF1B1316),
    surfaceContainerHigh = Color(0xFF241A18),
    surfaceContainerHighest = Color(0xFF2E201C),
    outline = Color(0xFF4A3026),
    outlineVariant = Color(0xFF33211B),
    error = BadRed
)

// Light
private val LightColorScheme = lightColorScheme(
    primary = Color(0xFFD9480F),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFE2D4),
    onPrimaryContainer = Color(0xFF3D1300),
    secondary = Color(0xFFEF6C1B),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFF8E5D6),
    onSecondaryContainer = Color(0xFF3A1900),
    tertiary = Color(0xFF1B8A5A),
    background = Color(0xFFF7F2EE),
    onBackground = Color(0xFF211512),
    surface = Color(0xFFFFFAF7),
    onSurface = Color(0xFF211512),
    surfaceVariant = Color(0xFFF3E7DF),
    onSurfaceVariant = Color(0xFF725B52),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFFFF8F4),
    surfaceContainer = Color(0xFFF6ECE5),
    surfaceContainerHigh = Color(0xFFEEE0D7),
    surfaceContainerHighest = Color(0xFFE5D4C9),
    outline = Color(0xFFD9B8A5),
    outlineVariant = Color(0xFFE6CFC1),
    error = Color(0xFFB42318)
)

// Sepia
private val SepiaColorScheme = lightColorScheme(
    primary = Color(0xFFC65B12),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF2D4B0),
    onPrimaryContainer = Color(0xFF3B1B00),
    secondary = Color(0xFFE07B1A),
    onSecondary = Color.White,
    background = Color(0xFFF0E2C8),
    onBackground = Color(0xFF332815),
    surface = Color(0xFFFBF2DC),
    onSurface = Color(0xFF332815),
    surfaceVariant = Color(0xFFEAD7B3),
    onSurfaceVariant = Color(0xFF745F3D),
    surfaceContainer = Color(0xFFF3E4C6),
    surfaceContainerHigh = Color(0xFFE8D3AE),
    outline = Color(0xFFB99C6D),
    outlineVariant = Color(0xFFCDB389),
    error = Color(0xFFA93226)
)

// High Contrast
private val ContrastColorScheme = darkColorScheme(
    primary = Color(0xFFFFB000),
    onPrimary = Color.Black,
    primaryContainer = Color(0xFF332300),
    onPrimaryContainer = Color(0xFFFFE066),
    secondary = Color(0xFFFFE066),
    onSecondary = Color.Black,
    background = Color.Black,
    onBackground = Color.White,
    surface = Color(0xFF0A0A0A),
    onSurface = Color.White,
    surfaceVariant = Color(0xFF1A1A1A),
    onSurfaceVariant = Color(0xFFD8D8D8),
    surfaceContainer = Color(0xFF121212),
    surfaceContainerHigh = Color(0xFF1F1F1F),
    outline = Color.White,
    outlineVariant = Color(0xFF808080),
    error = Color(0xFFFF6666)
)

private val AppTypography = Typography(
    displaySmall = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Bold, fontSize = 30.sp, lineHeight = 36.sp, letterSpacing = (-0.5).sp),
    headlineMedium = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.SemiBold, fontSize = 24.sp, lineHeight = 30.sp, letterSpacing = (-0.3).sp),
    headlineSmall = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp),
    titleLarge = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
    titleMedium = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp),
    titleSmall = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 18.sp),
    bodyLarge = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 18.sp),
    labelMedium = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.SemiBold, fontSize = 11.sp, lineHeight = 14.sp, letterSpacing = 0.4.sp),
    labelSmall = TextStyle(fontFamily = InterFont, fontWeight = FontWeight.Medium, fontSize = 10.sp, lineHeight = 12.sp)
)

private val AppShapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

data class ReaderPalette(
    val backdrop: Color,
    val pageBackground: Color,
    val text: Color,
    val muted: Color,
    val chrome: Color,
    val chromeContent: Color,
    val divider: Color
)

fun readerPalette(mode: ReaderColorMode): ReaderPalette = when (mode) {
    ReaderColorMode.DAY -> ReaderPalette(
        backdrop = Color(0xFFE7EAEE),
        pageBackground = Color(0xFFFFFFFF),
        text = Color(0xFF1A1614),
        muted = Color(0xFF5F5650),
        chrome = Color(0xFF104F5B), // crisp teal-slate chrome inspired by comfortable mobile readers
        chromeContent = Color.White,
        divider = Color(0xFFD2D8DF)
    )
    ReaderColorMode.SEPIA -> ReaderPalette(
        backdrop = Color(0xFFDCC9AA),
        pageBackground = Color(0xFFF6E9CF),
        text = Color(0xFF332612),
        muted = Color(0xFF6B5636),
        chrome = Color(0xFF594127),
        chromeContent = Color(0xFFFBF2DC),
        divider = Color(0xFFC5AF89)
    )
    ReaderColorMode.NIGHT -> ReaderPalette(
        backdrop = Color(0xFF0A080A),
        pageBackground = Color(0xFF161114),
        text = Color(0xFFEDE3DE),
        muted = Color(0xFF9F8B82),
        chrome = Color(0xFF1A1214),
        chromeContent = Color(0xFFF4EBE7),
        divider = Color(0xFF3A2720)
    )
    ReaderColorMode.TWILIGHT -> ReaderPalette(
        backdrop = Color(0xFF111521),
        pageBackground = Color(0xFF1B2130),
        text = Color(0xFFDFDFEA),
        muted = Color(0xFF959BB4),
        chrome = Color(0xFF161B28),
        chromeContent = Color(0xFFEAEAF5),
        divider = Color(0xFF2D364D)
    )
    ReaderColorMode.CONSOLE -> ReaderPalette(
        backdrop = Color(0xFF050A06),
        pageBackground = Color(0xFF0C140E),
        text = Color(0xFFC6F6D5),
        muted = Color(0xFF72B588),
        chrome = Color(0xFF09120B),
        chromeContent = Color(0xFFC6F6D5),
        divider = Color(0xFF1F3826)
    )
}

@Composable
fun FireCounselTheme(
    theme: ReaderTheme = ReaderTheme.DARK,
    content: @Composable () -> Unit
) {
    val scheme = when (theme) {
        ReaderTheme.DARK -> DarkColorScheme
        ReaderTheme.LIGHT -> LightColorScheme
        ReaderTheme.SEPIA -> SepiaColorScheme
        ReaderTheme.CONTRAST -> ContrastColorScheme
    }
    MaterialTheme(
        colorScheme = scheme,
        typography = AppTypography,
        shapes = AppShapes,
        content = content
    )
}
